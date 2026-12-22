/**
 * The Rust reader of `repo-tools clones` (design sections 17.3, 17.4 and 17.9): the function units
 * of one parsed file, the normal form of a body, and the rules that mark test code.
 *
 * The doc walk, the anchor of an item and the `///` text come from the analyser of `repo-tools docs`
 * (`src/docs/rust.ts`). This module adds only what a clone finder needs.
 */
import type { Node } from "web-tree-sitter";
import { docRunAbove } from "../docs/comments.ts";
import { containerOf, docLines, RUST, stubAnchor } from "../docs/rust.ts";
import type { Normal } from "./normalise.ts";
import { DOC_LIMIT, sha1, type Unit, type UnitKind } from "./units.ts";

/** The language id of the units that this module reads. */
export const RUST_LANGUAGE = "rust";

/** The last path segment of an attribute that marks a test. */
const TEST_ATTRIBUTES = new Set(["test", "bench", "test_case", "rstest"]);

/** The node types that name something. Each one gives the label `ID`. */
const IDENTIFIERS = new Set(["identifier", "field_identifier", "shorthand_field_identifier"]);

/** The node types of a literal value. Each one gives the label `LIT`. */
const LITERALS = new Set([
  "string_literal",
  "raw_string_literal",
  "char_literal",
  "integer_literal",
  "float_literal",
  "boolean_literal",
  "negative_literal",
]);

/**
 * The node types that give no label, and the walk skips the subtree: type syntax, items that only
 * declare a type or an import, attributes, comments, lifetimes, loop labels and modifier keywords.
 */
const NO_LABEL = new Set([
  "type_identifier",
  "primitive_type",
  "generic_type",
  "generic_type_with_turbofish",
  "scoped_type_identifier",
  "reference_type",
  "pointer_type",
  "array_type",
  "tuple_type",
  "unit_type",
  "function_type",
  "abstract_type",
  "dynamic_type",
  "bounded_type",
  "never_type",
  "bracketed_type",
  "qualified_type",
  "type_arguments",
  "type_parameters",
  "where_clause",
  "trait_bounds",
  "higher_ranked_trait_bound",
  "removed_trait_bound",
  "for_lifetimes",
  "struct_item",
  "enum_item",
  "union_item",
  "type_item",
  "use_declaration",
  "extern_crate_declaration",
  "attribute_item",
  "inner_attribute_item",
  "line_comment",
  "block_comment",
  "lifetime",
  "label",
  "mutable_specifier",
  "visibility_modifier",
  "function_modifiers",
]);

/** The delimiters of a token tree. They give no label. */
const DELIMITERS = new Set(["(", ")", "[", "]", "{", "}"]);

/** The node types of a name inside a token tree. */
const TOKEN_NAMES = new Set(["identifier", "type_identifier", "field_identifier", "metavariable"]);

/** The node types that carry an operator, so the walk asks no other node for one. */
const OPERATOR_NODES = new Set([
  "binary_expression",
  "compound_assignment_expr",
  "unary_expression",
  "range_expression",
]);

/** The operator of `node`: the field `operator`, the sign of a unary expression or a range. */
function operatorOf(node: Node): string | null {
  const field = node.childForFieldName("operator");
  if (field) return field.type;
  if (node.type === "unary_expression") return node.child(0)?.type ?? null;
  if (node.type === "range_expression") return node.children.find((c) => !c.isNamed)?.type ?? null;
  return null;
}

/**
 * Walks the token tree of a macro call. A name gives `ID`, a literal gives `LIT`, a nested tree
 * gives `token_tree`, and every other token gives `tt:` and its text. A delimiter, a lifetime and a
 * comment give nothing. The tokens keep their operators, so `a == b` and `a != b` differ.
 */
function walkTokens(tree: Node, out: Normal): void {
  out.labels.push("token_tree");
  for (const child of tree.children) {
    if (!child.isNamed) {
      if (!DELIMITERS.has(child.type)) out.labels.push(`tt:${child.type}`);
    } else if (child.type === "token_tree") {
      walkTokens(child, out);
    } else if (TOKEN_NAMES.has(child.type)) {
      out.labels.push("ID");
      out.names.add(child.text.toLowerCase());
    } else if (LITERALS.has(child.type)) {
      out.labels.push("LIT");
    } else if (!NO_LABEL.has(child.type)) {
      out.labels.push(child.type);
    }
  }
}

/** The macro name that a macro call gives to its label: the last segment of its path. */
function macroName(call: Node): string {
  const path = call.childForFieldName("macro")?.text ?? "";
  return path.slice(path.lastIndexOf(":") + 1);
}

/** Walks `node` and appends its labels (design section 17.4). */
function walk(node: Node, out: Normal): void {
  if (!node.isNamed) return;
  const type = node.type;
  if (NO_LABEL.has(type)) return;
  if (type === "parenthesized_expression") {
    const inner = node.namedChildren.find((c) => !NO_LABEL.has(c.type));
    if (inner) walk(inner, out);
    return;
  }
  if (IDENTIFIERS.has(type)) {
    out.labels.push("ID");
    out.names.add(node.text.toLowerCase());
    return;
  }
  if (LITERALS.has(type)) {
    out.labels.push("LIT");
    return;
  }
  if (type === "macro_invocation") {
    out.labels.push(`macro_invocation:${macroName(node)}`);
    const tokens = node.namedChildren.find((c) => c.type === "token_tree");
    if (tokens) walkTokens(tokens, out);
    return;
  }
  const operator = OPERATOR_NODES.has(type) ? operatorOf(node) : null;
  out.labels.push(operator ? `${type}:${operator}` : type);
  for (const child of node.namedChildren) walk(child, out);
}

/** The normal form of the function body `body` (design section 17.4). */
export function normaliseRust(body: Node): Normal {
  const out: Normal = { labels: [], names: new Set() };
  walk(body, out);
  return out;
}

/** True when a `cfg` argument tree names `test` outside a `not(...)`. */
function mentionsTest(tree: Node): boolean {
  const children = tree.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i] as Node;
    if (child.type === "identifier" && child.text === "not") {
      i++; // the tree that follows `not` is a negation
    } else if (child.type === "identifier" && child.text === "test") {
      return true;
    } else if (child.type === "token_tree" && mentionsTest(child)) {
      return true;
    }
  }
  return false;
}

/** True when the attribute item `item` marks test code: `#[test]`, `#[cfg(test)]`, `#[tokio::test]`. */
function isTestAttribute(item: Node): boolean {
  const attribute = item.namedChildren.find((c) => c.type === "attribute");
  const path = attribute?.namedChildren[0];
  if (!attribute || !path) return false;
  const last = path.text.slice(path.text.lastIndexOf(":") + 1);
  if (TEST_ATTRIBUTES.has(last)) return true;
  if (last !== "cfg") return false;
  const args = attribute.namedChildren.find((c) => c.type === "token_tree");
  return args !== undefined && mentionsTest(args);
}

/** The attribute items directly above `node`, over plain and doc comments. */
function attributesAbove(node: Node): Node[] {
  const found: Node[] = [];
  for (let prev = node.previousSibling; prev; prev = prev.previousSibling) {
    if (prev.type === "attribute_item") found.push(prev);
    else if (prev.type !== "line_comment" && prev.type !== "block_comment") break;
  }
  return found;
}

/** True when `node` is an item with a test attribute above it. */
function hasTestAttribute(node: Node): boolean {
  return attributesAbove(node).some(isTestAttribute);
}

/** True when a path is test code by its place: `tests/`, `benches/`, `tests.rs`, `*_test.rs`. */
export function isTestPath(path: string): boolean {
  return /(^|\/)(tests?|benches)\//.test(path) || /(^|\/)tests?\.rs$|_tests?\.rs$/.test(path);
}

/** The folder where the files of the modules of `file` live. */
function moduleDir(file: string): string {
  const slash = file.lastIndexOf("/");
  const dir = slash === -1 ? "" : file.slice(0, slash);
  const name = file.slice(slash + 1);
  if (name === "mod.rs" || name === "lib.rs" || name === "main.rs") return dir;
  return `${dir ? `${dir}/` : ""}${name.replace(/\.rs$/, "")}`;
}

/** The inline `mod` blocks above `node`, outermost first. */
function inlineMods(node: Node): string[] {
  const names: string[] = [];
  for (let up = node.parent; up; up = up.parent) {
    if (up.type === "mod_item") names.unshift(up.childForFieldName("name")?.text ?? "");
  }
  return names;
}

/**
 * The files that `file` names as test code: each `#[cfg(test)] mod name;` with no body names
 * `name.rs` and `name/mod.rs` in the folder of the modules of `file`.
 */
export function outOfLineTestModules(root: Node, file: string): string[] {
  const found: string[] = [];
  for (const mod of root.descendantsOfType("mod_item")) {
    if (mod.childForFieldName("body") || !hasTestAttribute(mod)) continue;
    const name = mod.childForFieldName("name")?.text;
    if (!name) continue;
    const dir = [moduleDir(file), ...inlineMods(mod)].filter((part) => part !== "").join("/");
    const base = dir ? `${dir}/${name}` : name;
    found.push(`${base}.rs`, `${base}/mod.rs`);
  }
  return found;
}

/** What the walk carries down into a subtree. */
interface Context {
  /** The type of the nearest `impl` or the trait of the nearest `trait`, or an empty string. */
  container: string;
  /** True inside the body of a function or a closure. */
  inFn: boolean;
  /** True inside an item that has a test attribute, or in a test file. */
  inTest: boolean;
}

/** The text of a type or trait node on one line. */
const flat = (node: Node): string => node.text.replace(/\s+/g, " ");

/** The container that an `impl` block gives: `Type`, or `Type as Trait` for a trait impl. */
function implContainer(impl: Node): string {
  const type = impl.childForFieldName("type");
  const trait = impl.childForFieldName("trait");
  if (!type) return "";
  return trait ? `${flat(type)} as ${flat(trait)}` : flat(type);
}

/** True when the item has a `pub` of any form: `pub`, `pub(crate)`, `pub(super)`, `pub(in path)`. */
const hasVisibility = (node: Node): boolean =>
  node.namedChildren.some((c) => c.type === "visibility_modifier");

/** True when a function item is on the public surface (design section 17.3). */
function isExported(fn: Node, ctx: Context): boolean {
  if (ctx.inFn) return false;
  const holder = containerOf(fn);
  if (holder?.type === "trait_item") return hasVisibility(holder);
  if (holder?.type === "impl_item" && holder.childForFieldName("trait")) return false;
  return hasVisibility(fn);
}

/** The text of the `///` lines above `node`, up to the first heading, cut to `DOC_LIMIT`. */
function docOf(node: Node): string {
  const lines = docLines(docRunAbove(node, RUST)).map((line) => line.trim());
  const heading = lines.findIndex((line) => /^#+\s/.test(line));
  const text = (heading === -1 ? lines : lines.slice(0, heading)).filter((line) => line !== "");
  return text.join(" ").slice(0, DOC_LIMIT);
}

/** The number of parameters of a function item, without `self`, or of a closure. */
function paramCount(fn: Node): number {
  if (fn.type === "closure_expression") {
    const list = fn.namedChildren.find((c) => c.type === "closure_parameters");
    return list?.namedChildren.filter((c) => !c.type.endsWith("comment")).length ?? 0;
  }
  const list = fn.childForFieldName("parameters");
  return (
    list?.namedChildren.filter((c) => c.type === "parameter" || c.type === "variadic_parameter")
      .length ?? 0
  );
}

/** True for an `async` function item or an `async` closure. */
function isAsync(fn: Node): boolean {
  if (fn.type === "closure_expression") return fn.children.some((c) => c.type === "async");
  return (
    fn.namedChildren
      .find((c) => c.type === "function_modifiers")
      ?.children.some((c) => c.type === "async") ?? false
  );
}

/** A function that a node declares: the function node, its name and its first node. */
interface Declared {
  fn: Node;
  name: string;
  kind: UnitKind;
  anchor: Node;
}

/** The function that `node` declares, or null: a `fn` item, or a closure that `let` binds. */
function declared(node: Node, ctx: Context): Declared | null {
  if (node.type === "function_item") {
    const name = node.childForFieldName("name")?.text;
    if (!name) return null;
    const holder = containerOf(node)?.type;
    let kind: UnitKind = "function";
    if (ctx.inFn) kind = "local";
    else if (holder === "impl_item" || holder === "trait_item") kind = "method";
    return { fn: node, name, kind, anchor: stubAnchor(node) };
  }
  if (node.type === "let_declaration") {
    const value = node.childForFieldName("value");
    const pattern = node.childForFieldName("pattern");
    if (value?.type !== "closure_expression" || pattern?.type !== "identifier") return null;
    return { fn: value, name: pattern.text, kind: "closure", anchor: stubAnchor(node) };
  }
  return null;
}

/** Builds the unit of `d`, or returns null when its body is missing or has too few labels. */
function buildUnit(
  d: Declared,
  ctx: Context,
  source: string,
  file: string,
  minNodes: number,
): Unit | null {
  const body = d.fn.childForFieldName("body");
  if (!body) return null;
  // A body gives at most one label for each node, so a small tree needs no walk.
  if (body.descendantCount + 1 < minNodes) return null;
  const { labels, names } = normaliseRust(body);
  if (labels.length < minNodes) return null;
  const startLine = d.anchor.startPosition.row + 1;
  const endLine = d.fn.endPosition.row + 1;
  return {
    file,
    name: d.name,
    container: ctx.container,
    kind: d.kind,
    exported: d.fn.type === "function_item" && isExported(d.fn, ctx),
    startLine,
    endLine,
    loc: endLine - startLine + 1,
    params: paramCount(d.fn),
    async: isAsync(d.fn),
    nodes: labels.length,
    doc: docOf(d.anchor),
    exactHash: sha1(labels.join(" ")),
    textHash: sha1(source.slice(body.startIndex, body.endIndex).replace(/\s+/g, "")),
    language: RUST_LANGUAGE,
    test: ctx.inTest,
    startIndex: d.fn.startIndex,
    endIndex: d.fn.endIndex,
    labels,
    names,
  };
}

/** The node types of an item that can carry a test attribute for the items below it. */
const TEST_SCOPES = new Set(["function_item", "mod_item", "impl_item", "trait_item"]);

/** The node types that declare a unit. */
const DECLARING = ["function_item", "let_declaration"];

/**
 * The units of the parsed file `root`, in document order. `source` is the text that was parsed.
 * `file` is the POSIX path that the units carry.
 *
 * The walk finds the declaring nodes with one search of the tree, and it reads the context of each
 * (the container, the function body and the test attribute) from its ancestors. Each ancestor is
 * read once, so the cost does not grow with the depth of the nesting.
 */
export function rustUnitsOf(root: Node, source: string, file: string, minNodes: number): Unit[] {
  const wholeFile =
    isTestPath(file) ||
    root.namedChildren.some((c) => c.type === "inner_attribute_item" && isTestAttribute(c));
  const outside: Context = { container: "", inFn: false, inTest: wholeFile };
  const below = new Map<number, Context>();
  /** The context that the children of `scope` see. */
  const inside = (scope: Node): Context => {
    const known = below.get(scope.id);
    if (known) return known;
    let ctx = scope.parent ? inside(scope.parent) : outside;
    if (!ctx.inTest && TEST_SCOPES.has(scope.type) && hasTestAttribute(scope)) {
      ctx = { ...ctx, inTest: true };
    }
    if (scope.type === "impl_item") ctx = { ...ctx, container: implContainer(scope) };
    else if (scope.type === "trait_item") {
      ctx = { ...ctx, container: scope.childForFieldName("name")?.text ?? "" };
    } else if (scope.type === "function_item" || scope.type === "closure_expression") {
      ctx = { ...ctx, inFn: true };
    }
    below.set(scope.id, ctx);
    return ctx;
  };
  const units: Unit[] = [];
  for (const node of root.descendantsOfType(DECLARING)) {
    let here = node.parent ? inside(node.parent) : outside;
    if (!here.inTest && TEST_SCOPES.has(node.type) && hasTestAttribute(node)) {
      here = { ...here, inTest: true };
    }
    const found = declared(node, here);
    if (!found) continue;
    const unit = buildUnit(found, here, source, file, minNodes);
    if (unit) units.push(unit);
  }
  return units;
}
