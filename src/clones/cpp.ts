/**
 * The C and C++ reader of `repo-tools clones` (design sections 17.3, 17.4 and 17.12): the function
 * units of one parsed file, the normal form of a body, and the rules that mark test code.
 *
 * The declarator walk (the function declarator, the leaf name) comes from the analyser of
 * `repo-tools docs` (`src/docs/cfamily.ts`). This module adds only what a clone finder needs.
 */
import type { Node } from "web-tree-sitter";
import { functionDeclaratorOf, leafName, leafOf } from "../docs/cfamily.ts";
import { classifyArea } from "../map/discovery.ts";
import type { Normal } from "./normalise.ts";
import {
  type Declaration,
  DOC_LIMIT,
  type ReadOptions,
  sha1,
  type Unit,
  type UnitKind,
} from "./units.ts";

/** The language id of the units that this module reads. */
export const CPP_LANGUAGE = "cpp";

/** The node types that name something. Each one gives the label `ID`. */
const IDENTIFIERS = new Set([
  "identifier",
  "field_identifier",
  "namespace_identifier",
  "statement_identifier",
]);

/** The node types of a literal value. Each one gives the label `LIT`. */
const LITERALS = new Set([
  "string_literal",
  "raw_string_literal",
  "concatenated_string",
  "char_literal",
  "number_literal",
  "user_defined_literal",
  "true",
  "false",
  "null",
]);

/**
 * The node types that give no label, and the walk skips the subtree: the names of types, the
 * declarations that only declare a type or an alias, attributes, comments and preprocessor lines
 * that define or include.
 */
const NO_LABEL = new Set([
  "type_identifier",
  "primitive_type",
  "sized_type_specifier",
  "placeholder_type_specifier",
  "template_type",
  "dependent_type",
  "decltype",
  "class_specifier",
  "struct_specifier",
  "union_specifier",
  "enum_specifier",
  "alias_declaration",
  "type_definition",
  "using_declaration",
  "namespace_alias_definition",
  "attribute_declaration",
  "attribute_specifier",
  "attribute",
  "ms_declspec_modifier",
  "alignas_qualifier",
  "comment",
  "preproc_def",
  "preproc_function_def",
  "preproc_include",
  "preproc_call",
  "preproc_arg",
  "preproc_directive",
  "virtual_specifier",
]);

/**
 * The node types of a qualifier, a storage word or a default capture. The label keeps the word:
 * `const` is not `volatile`, and `[=]` is not `[&]`.
 */
const WORD_NODES = new Set(["type_qualifier", "storage_class_specifier", "lambda_default_capture"]);

/** The node types that hold an operator in the field `operator`. */
const OPERATOR_NODES = new Set([
  "binary_expression",
  "unary_expression",
  "update_expression",
  "assignment_expression",
  "pointer_expression",
  "field_expression",
  "fold_expression",
]);

/** The declarator types of a reference. */
const REFERENCES = new Set(["reference_declarator", "abstract_reference_declarator"]);

/** The cast operators. The grammar reads each as the name of a template function. */
const CASTS = new Set(["static_cast", "dynamic_cast", "const_cast", "reinterpret_cast"]);

/** A macro name by the convention: capital letters, digits and underscores, three characters or more. */
const MACRO_NAME = /^[A-Z][A-Z0-9_]{2,}$/;

/** True when `node` is the callee of the call expression `parent`. */
function isCallee(node: Node, parent: Node | null | undefined): boolean {
  return parent?.type === "call_expression" && parent.childForFieldName("function")?.id === node.id;
}

/**
 * Walks `root` and appends its labels in pre-order (design section 17.12). The walk keeps its own
 * stack, so a function with a very long expression or a deep nest cannot overflow the call stack.
 * The stack holds the parent of each node: `node.parent` costs the depth of the node, and a long
 * expression is deep.
 */
function walk(root: Node, out: Normal): void {
  const stack: Node[] = [root];
  const parents: (Node | null)[] = [null];
  for (
    let node = stack.pop(), parent = parents.pop();
    node;
    node = stack.pop(), parent = parents.pop()
  ) {
    if (!node.isNamed) continue;
    const type = node.type;
    if (NO_LABEL.has(type)) continue;
    if (type === "parenthesized_expression") {
      const inner = node.namedChildren.find((c) => !NO_LABEL.has(c.type));
      if (inner) {
        stack.push(inner);
        parents.push(node);
      }
      continue;
    }
    if (IDENTIFIERS.has(type)) {
      const text = node.text;
      if (parent?.type === "template_function" && CASTS.has(text)) {
        out.labels.push(`cast:${text}`);
      } else if (isCallee(node, parent) && MACRO_NAME.test(text)) {
        out.labels.push(`macro:${text}`);
        out.names.add(text.toLowerCase());
      } else {
        out.labels.push("ID");
        out.names.add(text.toLowerCase());
      }
      continue;
    }
    if (LITERALS.has(type)) {
      out.labels.push("LIT");
      continue;
    }
    if (WORD_NODES.has(type)) {
      out.labels.push(`${type}:${node.text}`);
      continue;
    }
    // A reference declarator keeps `&` or `&&`: its first token tells a reference from a forwarding one.
    let operator: Node | null = null;
    if (REFERENCES.has(type)) operator = node.child(0);
    else if (OPERATOR_NODES.has(type)) operator = node.childForFieldName("operator");
    // `delete[] p` and `delete p` differ as `new int[1]` and `new int(1)` do: the brackets are tokens with no name.
    const brackets = type === "delete_expression" && node.children.some((c) => c.type === "[");
    out.labels.push(operator ? `${type}:${operator.type}` : brackets ? `${type}:[]` : type);
    const children = node.namedChildren;
    // A qualified name in the `type` field is a type. A `type_descriptor` keeps its shape (`const T&`).
    const typed = children.some((c) => c.type === "qualified_identifier")
      ? node.childForFieldName("type")?.id
      : undefined;
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i] as Node;
      if (child.type === "qualified_identifier" && child.id === typed) continue;
      stack.push(child);
      parents.push(node);
    }
  }
}

/** The normal form of the nodes `parts` of one function: the initializer list and the body (design section 17.12). */
export function normaliseCpp(...parts: Node[]): Normal {
  const out: Normal = { labels: [], names: new Set() };
  for (const part of parts) walk(part, out);
  return out;
}

/** The declarator kinds that give a shape to a parameter or a result. */
const SHAPES: Readonly<Record<string, string>> = {
  pointer_declarator: "ptr",
  abstract_pointer_declarator: "ptr",
  array_declarator: "arr",
  abstract_array_declarator: "arr",
};

/** The shape of a declarator chain: `val`, or `ptr`, `ref`, `rref` and `arr` from the outside in. */
function shapeOf(declarator: Node | null): string {
  const parts: string[] = [];
  for (let node = declarator; node; ) {
    if (node.type === "function_declarator") break;
    const reference =
      node.type === "reference_declarator" || node.type === "abstract_reference_declarator";
    if (reference) parts.push(node.text.trimStart().startsWith("&&") ? "rref" : "ref");
    else if (SHAPES[node.type]) parts.push(SHAPES[node.type] as string);
    node =
      node.childForFieldName("declarator") ??
      node.namedChildren.find((c) => c.type.endsWith("_declarator")) ??
      null;
  }
  return parts.length === 0 ? "val" : parts.join("-");
}

/** True when a direct child of `node` is the qualifier `const`. */
const hasConst = (node: Node): boolean =>
  node.children.some((c) => c.type === "type_qualifier" && c.text === "const");

/**
 * The labels of the signature (design section 17.12): how the result and each parameter pass (by
 * value, by reference or by pointer, with or without `const`), and the `const` or the reference
 * qualifier of a member function. A type name gives no label, but a change of how a value passes
 * changes what the function does.
 */
function signatureLabels(fn: Node, declarator: Node): string[] {
  const labels: string[] = [];
  const trailing = declarator.namedChildren.find((c) => c.type === "trailing_return_type");
  const resultType = trailing?.namedChildren.find((c) => c.type === "type_descriptor");
  if (resultType) {
    labels.push(
      `sig:r=${hasConst(resultType) ? "const-" : ""}${shapeOf(resultType.childForFieldName("declarator"))}`,
    );
  } else if (fn.childForFieldName("type")) {
    labels.push(
      `sig:r=${hasConst(fn) ? "const-" : ""}${shapeOf(fn.childForFieldName("declarator"))}`,
    );
  }
  for (const part of declarator.namedChildren) {
    if (part.type === "type_qualifier") labels.push(`sig:m=${part.text}`);
    else if (part.type === "ref_qualifier") labels.push(`sig:m=${part.text}`);
  }
  const list = declarator.childForFieldName("parameters");
  for (const param of list?.namedChildren ?? []) {
    if (param.type === "variadic_parameter_declaration") labels.push("sig:p=...");
    else if (
      param.type === "parameter_declaration" ||
      param.type === "optional_parameter_declaration"
    ) {
      labels.push(
        `sig:p=${hasConst(param) ? "const-" : ""}${shapeOf(param.childForFieldName("declarator"))}`,
      );
    }
  }
  return labels;
}

/** True when a path is test code: a file of the census area `tests`, or below a folder that the config lists. */
export function isTestPath(path: string, folders: readonly string[] = []): boolean {
  if (classifyArea(path) === "tests") return true;
  return folders.some((dir) => path === dir || path.startsWith(`${dir.replace(/\/+$/, "")}/`));
}

/** The text of a name on one line, with no white space. */
const flat = (node: Node): string => node.text.replace(/\s+/g, "");

/** `a::b`, or the one that is not empty. */
const join = (outer: string, inner: string): string =>
  outer && inner ? `${outer}::${inner}` : outer || inner;

/** What the walk carries down into a subtree. */
interface Context {
  /** The namespaces, classes and the qualifier of the nearest function, joined by `::`. */
  container: string;
  /** True inside a function body or a lambda. */
  inFn: boolean;
  /** True inside an anonymous namespace: the names are private to the file. */
  hidden: boolean;
}

/** The last segment of `a::b::c`, without the template arguments: `c`. */
function tail(path: string): string {
  const at = path.lastIndexOf("::");
  return (at === -1 ? path : path.slice(at + 2)).replace(/<.*$/, "");
}

/** The qualifier of an out-of-line definition: `A::B` of `A::B::f`, or an empty string. */
function qualifierOf(declarator: Node): string {
  const scopes: string[] = [];
  let leaf: Node | null = leafOf(declarator);
  while (leaf?.type === "qualified_identifier") {
    const scope = leaf.childForFieldName("scope");
    if (scope) scopes.push(flat(scope));
    leaf = leaf.childForFieldName("name");
  }
  return scopes.join("::");
}

/** The kind of a unit that a function definition declares. */
interface Declared {
  fn: Node;
  /** The function declarator, or the cast operator that holds the name. */
  declarator: Node | null;
  name: string;
  kind: UnitKind;
  anchor: Node;
  qualified: boolean;
}

/** The node that starts a declaration: the template header and the single-line `extern "C"` belong to it. */
function anchorOf(node: Node): Node {
  let anchor = node;
  for (;;) {
    const parent = anchor.parent;
    const single =
      parent?.type === "linkage_specification" &&
      parent.childForFieldName("body")?.type !== "declaration_list";
    if (parent?.type === "template_declaration" || single) anchor = parent as Node;
    else return anchor;
  }
}

/** True when the member `node` is public in every class that holds it. */
function isPublicMember(node: Node): boolean {
  let member = node;
  for (let up = node.parent; up; up = up.parent) {
    if (up.type !== "field_declaration_list") {
      member = up;
      continue;
    }
    let verdict: boolean | null = null;
    for (let sibling = member.previousSibling; sibling; sibling = sibling.previousSibling) {
      if (sibling.type === "access_specifier") {
        verdict = sibling.text.startsWith("public");
        break;
      }
    }
    verdict ??= up.parent?.type !== "class_specifier";
    if (!verdict) return false;
    member = up;
  }
  return true;
}

/** True when the function is virtual, an override or final: a caller reaches it through the base. */
function isVirtual(fn: Node, declarator: Node | null): boolean {
  return (
    fn.children.some((c) => c.type === "virtual") ||
    (declarator?.namedChildren.some((c) => c.type === "virtual_specifier") ?? false)
  );
}

/** True when a function definition is on the public surface (design section 17.12). */
function isExported(d: Declared, ctx: Context): boolean {
  if (d.kind === "closure" || d.kind === "ctor" || d.kind === "dtor" || d.kind === "local")
    return false;
  if (ctx.inFn || ctx.hidden || d.qualified) return false;
  if (d.name.startsWith("operator") || d.name === "main") return false;
  if (isVirtual(d.fn, d.declarator)) return false;
  const inClass =
    d.fn.parent?.type === "field_declaration_list" ||
    anchorOf(d.fn).parent?.type === "field_declaration_list";
  if (inClass) return isPublicMember(d.fn);
  return !d.fn.children.some((c) => c.type === "storage_class_specifier" && c.text === "static");
}

/** The number of parameters of the function declarator `declarator`. */
function paramCount(declarator: Node | null): number {
  const list = declarator?.childForFieldName("parameters");
  if (!list) return 0;
  const params = list.namedChildren.filter(
    (c) =>
      c.type === "parameter_declaration" ||
      c.type === "optional_parameter_declaration" ||
      c.type === "variadic_parameter_declaration",
  );
  // `f(void)` has no parameter.
  const only = params.length === 1 ? params[0] : undefined;
  if (only?.type === "parameter_declaration" && only.text.trim() === "void") return 0;
  return params.length;
}

/** True when the function `fn` has `body` as a body that holds code: not `= default` and not `= delete`. */
function hasCodeBody(fn: Node): Node | null {
  const body = fn.childForFieldName("body");
  if (!body || body.type === "default_method_clause" || body.type === "delete_method_clause")
    return null;
  return body;
}

/** The text of the doc comments directly above `anchor`, up to the first tag, cut to `DOC_LIMIT`. */
function docOf(anchor: Node): string {
  const run: Node[] = [];
  let below = anchor;
  for (let prev = anchor.previousSibling; prev?.type === "comment"; prev = prev.previousSibling) {
    if (!/^(?:\/\*\*(?![/*])|\/\*!|\/\/\/(?!<)|\/\/!(?!<))/.test(prev.text)) break;
    if (below.startPosition.row - prev.endPosition.row > 1) break;
    run.unshift(prev);
    below = prev;
  }
  const lines = run.flatMap((comment) => {
    const text = comment.text;
    if (text.startsWith("//")) return [text.replace(/^\/\/[/!] ?/, "").trim()];
    return text
      .replace(/^\/\*[*!]/, "")
      .replace(/\*\/$/, "")
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*\* ?/, "").trim());
  });
  const kept: string[] = [];
  for (const line of lines) {
    const tag = /^[@\\](\w+)\s*(.*)$/.exec(line);
    if (!tag) kept.push(line);
    else if (tag[1] === "brief" || tag[1] === "details") kept.push(tag[2] as string);
    else break;
  }
  return kept
    .filter((l) => l !== "")
    .join(" ")
    .slice(0, DOC_LIMIT);
}

/** True when the function declarator or the function holds an error node. */
const broken = (fn: Node): boolean => fn.hasError;

/** Everything that a function body gives a unit: built once for each declared function. */
function buildUnit(
  d: Declared,
  ctx: Context,
  source: string,
  file: string,
  minNodes: number,
  test: boolean,
): Unit | null {
  const body = hasCodeBody(d.fn);
  if (!body) return null;
  // A body gives at most one label for each node, so a small tree needs no walk.
  if (d.fn.descendantCount + 8 < minNodes) return null;
  const init = d.fn.namedChildren.filter((c) => c.type === "field_initializer_list");
  const { labels: bodyLabels, names } = normaliseCpp(...init, body);
  const signature =
    d.declarator?.type === "function_declarator" && d.fn.type === "function_definition"
      ? signatureLabels(d.fn, d.declarator)
      : [];
  const labels = [...signature, ...bodyLabels];
  if (labels.length < minNodes) return null;
  const startLine = d.anchor.startPosition.row + 1;
  const endLine = d.fn.endPosition.row + 1;
  return {
    file,
    name: d.name,
    container: ctx.container,
    kind: d.kind,
    exported: isExported(d, ctx),
    startLine,
    endLine,
    loc: endLine - startLine + 1,
    params:
      d.fn.type === "lambda_expression"
        ? paramCount(d.fn.childForFieldName("declarator"))
        : paramCount(d.declarator),
    async: false,
    nodes: labels.length,
    doc: docOf(d.anchor),
    exactHash: sha1(labels.join(" ")),
    textHash: sha1(source.slice(body.startIndex, body.endIndex).replace(/\s+/g, "")),
    language: CPP_LANGUAGE,
    test,
    parseError: broken(d.fn),
    ...(d.qualified &&
    (d.kind === "function" || d.kind === "method") &&
    !d.name.startsWith("operator") &&
    d.name !== "main"
      ? { memberKey: memberKeyOf(ctx.container, d.name) }
      : {}),
    startIndex: d.fn.startIndex,
    endIndex: d.fn.endIndex,
    labels,
    names,
  };
}

/** The cast operator that a qualified name holds (`Foo::operator bool`), or null. */
function castOperatorOf(top: Node): Node | null {
  let leaf: Node | null = leafOf(top);
  while (leaf?.type === "qualified_identifier") leaf = leaf.childForFieldName("name");
  return leaf?.type === "operator_cast" ? leaf : null;
}

/** The declared function of a `function_definition`, or null when it holds no name. */
function declaredFunction(
  fn: Node,
  ctx: Context,
  namespaces: ReadonlySet<string>,
): Declared | null {
  const top = fn.childForFieldName("declarator");
  if (!top) return null;
  // `Foo::operator bool() const` has no function declarator: the name holds the cast.
  const declarator = functionDeclaratorOf(fn) ?? castOperatorOf(top);
  if (!declarator) return null;
  const leaf = leafOf(
    declarator.type === "function_declarator"
      ? (declarator.childForFieldName("declarator") ?? declarator)
      : top,
  );
  const name = leafName(leaf);
  if (name === "<anonymous>" || name === "") return null;
  const qualifier = qualifierOf(top);
  const owner = tail(qualifier !== "" ? qualifier : ctx.container);
  const inClass =
    fn.parent?.type === "field_declaration_list" ||
    anchorOf(fn).parent?.type === "field_declaration_list";
  let kind: UnitKind = "function";
  if (ctx.inFn) kind = "local";
  else if (name.startsWith("~")) kind = "dtor";
  else if (name === owner && fn.childForFieldName("type") === null && (qualifier !== "" || inClass))
    kind = "ctor";
  else if (inClass || (qualifier !== "" && !namespaces.has(qualifier))) kind = "method";
  return { fn, declarator, name, kind, anchor: anchorOf(fn), qualified: qualifier !== "" };
}

/** The lambda that a name holds: `auto f = [](...) {...};` and `auto f = ...;` as a member. */
function declaredLambda(lambda: Node): Declared | null {
  const holder = lambda.parent;
  if (!holder) return null;
  let name: Node | null = null;
  let anchor: Node | null = null;
  if (holder.type === "init_declarator" && holder.childForFieldName("value")?.id === lambda.id) {
    name = holder.childForFieldName("declarator");
    anchor = holder.parent;
  } else if (
    holder.type === "field_declaration" &&
    holder.childForFieldName("default_value")?.id === lambda.id
  ) {
    name = holder.childForFieldName("declarator");
    anchor = holder;
  }
  if (!name || !anchor || (name.type !== "identifier" && name.type !== "field_identifier"))
    return null;
  return {
    fn: lambda,
    declarator: null,
    name: name.text,
    kind: "closure",
    anchor: anchorOf(anchor),
    qualified: false,
  };
}

/** The names of the namespaces that the file declares, with the nested forms `a::b` and each prefix. */
function namespaceNames(nodes: readonly Node[]): Set<string> {
  const names = new Set<string>();
  for (const ns of nodes) {
    if (ns.type !== "namespace_definition") continue;
    const name = ns.childForFieldName("name");
    if (!name) continue;
    const parts = flat(name).split("::");
    for (let i = 1; i <= parts.length; i++) names.add(parts.slice(0, i).join("::"));
    names.add(parts.at(-1) as string);
  }
  return names;
}

/** The context that the children of `scope` see, from the context `ctx` of the parent of `scope`. */
function enclosed(scope: Node, ctx: Context): Context {
  const name = scope.childForFieldName("name");
  if (scope.type === "namespace_definition") {
    return name ? { ...ctx, container: join(ctx.container, flat(name)) } : { ...ctx, hidden: true };
  }
  if (
    scope.type === "class_specifier" ||
    scope.type === "struct_specifier" ||
    scope.type === "union_specifier"
  ) {
    return name ? { ...ctx, container: join(ctx.container, flat(name)) } : ctx;
  }
  if (scope.type === "function_definition") {
    const top = scope.childForFieldName("declarator");
    return { ...ctx, inFn: true, container: join(ctx.container, top ? qualifierOf(top) : "") };
  }
  if (scope.type === "lambda_expression") return { ...ctx, inFn: true };
  return ctx;
}

/**
 * The units of the parsed file `root`, in document order. `source` is the text that was parsed.
 * `file` is the POSIX path that the units carry.
 *
 * One search of the tree finds the functions and the lambdas. The walk reads the context of each
 * (the namespaces, the classes, the function) from its ancestors. Each ancestor is read once.
 */
export function cppUnitsOf(
  root: Node,
  source: string,
  file: string,
  minNodes: number,
  options: Partial<ReadOptions> = {},
): Unit[] {
  const test = isTestPath(file, options.testFolders ?? []);

  const outside: Context = { container: "", inFn: false, hidden: false };
  const below = new Map<number, Context>();
  /** The context that the children of `scope` see. The climb to the first known ancestor keeps no call stack. */
  const inside = (scope: Node): Context => {
    const unknown: Node[] = [];
    let ctx = outside;
    for (let up: Node | null = scope; up; up = up.parent) {
      const known = below.get(up.id);
      if (known) {
        ctx = known;
        break;
      }
      unknown.push(up);
    }
    for (let i = unknown.length - 1; i >= 0; i--) {
      const node = unknown[i] as Node;
      ctx = enclosed(node, ctx);
      below.set(node.id, ctx);
    }
    return ctx;
  };
  const units: Unit[] = [];
  const nodes = root.descendantsOfType([
    "function_definition",
    "lambda_expression",
    "namespace_definition",
  ]);
  const namespaces = namespaceNames(nodes);
  for (const node of nodes) {
    if (node.type === "namespace_definition") continue;
    const here = node.parent ? inside(node.parent) : outside;
    const found =
      node.type === "function_definition"
        ? declaredFunction(node, here, namespaces)
        : declaredLambda(node);
    if (!found) continue;
    const ctx =
      found.kind === "function" ||
      found.kind === "method" ||
      found.kind === "ctor" ||
      found.kind === "dtor"
        ? {
            ...here,
            container: join(
              here.container,
              qualifierOf(found.fn.childForFieldName("declarator") as Node),
            ),
          }
        : here;
    const unit = buildUnit(found, ctx, source, file, minNodes, test);
    if (unit) units.push(unit);
  }
  return units;
}

/** Where a walk of declarations stands: the namespaces and classes above, and whether they are reachable. */
interface Place {
  container: string;
  open: boolean;
}

/** The key of a function that a namespace or a class declares. */
export const memberKeyOf = (container: string, name: string): string => join(container, name);

/** True when the declaration `item` is static: a function that no other file can name. */
const isStatic = (item: Node): boolean =>
  item.children.some((c) => c.type === "storage_class_specifier" && c.text === "static");

/** A list of nodes that the walk of declarations still has to read, and the place that holds them. */
interface Frame {
  children: readonly Node[];
  next: number;
  place: Place;
  /** The access of the class that holds the nodes, or null outside a class. */
  access: { open: boolean } | null;
}

/**
 * The declarations of a block: the walk enters the namespaces, the classes and the groups. The walk
 * keeps its own stack of frames and reads the nodes of a frame in order, so a deep nest of groups
 * cannot overflow the call stack.
 */
function declarationsIn(
  children: readonly Node[],
  place: Place,
  out: Declaration[],
  access: { open: boolean } | null,
): void {
  const frames: Frame[] = [{ children, next: 0, place, access }];
  for (let frame = frames.at(-1); frame; frame = frames.at(-1)) {
    const child = frame.children[frame.next++];
    if (!child) {
      frames.pop();
      continue;
    }
    if (child.type === "access_specifier") {
      if (frame.access) frame.access.open = child.text.startsWith("public");
      continue;
    }
    let item = child;
    while (item.type === "template_declaration") item = item.namedChildren.at(-1) ?? item;
    const reachable = frame.access ? frame.place.open && frame.access.open : frame.place.open;
    let entered: Frame | null = null;
    if (item.type === "declaration" || item.type === "field_declaration") {
      const fn = functionDeclaratorOf(item);
      if (fn) {
        const name = leafName(
          leafOf(fn.type === "operator_cast" ? fn : (fn.childForFieldName("declarator") ?? fn)),
        );
        const open =
          reachable && !isVirtual(item, fn) && (frame.access !== null || !isStatic(item));
        out.push({ name, member: { key: memberKeyOf(frame.place.container, name), open } });
      }
      const type = item.childForFieldName("type");
      if (type) entered = enter(type, frame.place, reachable, null);
    } else if (item.type === "friend_declaration") {
      for (const inner of item.namedChildren) {
        const fn = inner.type === "declaration" ? functionDeclaratorOf(inner) : null;
        if (fn) out.push({ name: leafName(leafOf(fn.childForFieldName("declarator") ?? fn)) });
      }
    } else {
      entered = enter(item, frame.place, reachable, frame.access);
    }
    if (entered) frames.push(entered);
  }
}

/**
 * The frame of a node that can hold declarations: a namespace, a class, a linkage block or a
 * preprocessor group. A preprocessor group shares the access of the class that holds it, so `access`
 * goes into the group. Another node gives null.
 */
function enter(
  node: Node,
  place: Place,
  reachable: boolean,
  access: { open: boolean } | null,
): Frame | null {
  const name = node.childForFieldName("name");
  switch (node.type) {
    case "namespace_definition": {
      const body = node.childForFieldName("body");
      if (!body) return null;
      return {
        children: body.namedChildren,
        next: 0,
        place: {
          container: name ? join(place.container, flat(name)) : place.container,
          open: name ? place.open : false,
        },
        access: null,
      };
    }
    case "class_specifier":
    case "struct_specifier":
    case "union_specifier": {
      const body = node.childForFieldName("body");
      if (!body) return null;
      return {
        children: body.namedChildren,
        next: 0,
        place: {
          container: name ? join(place.container, flat(name)) : place.container,
          open: reachable,
        },
        access: { open: node.type !== "class_specifier" },
      };
    }
    case "linkage_specification": {
      const body = node.childForFieldName("body");
      if (!body) return null;
      return {
        children: body.type === "declaration_list" ? body.namedChildren : [body],
        next: 0,
        place,
        access: null,
      };
    }
    case "preproc_if":
    case "preproc_ifdef":
    case "preproc_else":
    case "preproc_elif":
    case "ERROR":
      return { children: node.namedChildren, next: 0, place, access };
    default:
      return null;
  }
}

/**
 * The functions that the file declares and does not define: a prototype, a member declaration and a
 * friend declaration. The report of unreferenced functions counts such a place as no use of the name
 * (design section 17.11). An out-of-line definition takes its `exported` flag from the declaration
 * that shares its key. The walk skips the bodies of functions.
 */
export function cppDeclarations(root: Node): Declaration[] {
  const out: Declaration[] = [];
  declarationsIn(root.namedChildren, { container: "", open: true }, out, null);
  return out;
}
