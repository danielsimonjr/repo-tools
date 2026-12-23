/**
 * The Rust reader of `repo-tools clones` (design sections 17.3, 17.4 and 17.9): which items are
 * units, what each unit field holds, what the normal form erases and keeps, and which code is test
 * code. The language table is tested here too.
 */
import { afterAll, describe, expect, test } from "bun:test";
import type { Tree } from "web-tree-sitter";
import { LANGUAGES, languageOfPath } from "../../src/clones/languages.ts";
import {
  isTestPath,
  normaliseRust,
  outOfLineTestModules,
  rustUnitsOf,
} from "../../src/clones/rust.ts";
import type { Unit } from "../../src/clones/units.ts";
import { loadGrammar, parserFor } from "../../src/map/grammars.ts";

const trees: Tree[] = [];

// The tests parse while bun collects them, so the grammar loads first.
await loadGrammar("rust");

afterAll(() => {
  for (const tree of trees) tree.delete();
});

/** Parses `source` as Rust and keeps the tree until the end of the run. */
function parse(source: string): Tree {
  const tree = parserFor("rust").parse(source);
  if (!tree) throw new Error("the parser returned no tree");
  trees.push(tree);
  return tree;
}

/** The units of `source` with no size limit. */
function units(source: string, minNodes = 1, file = "a.rs"): Unit[] {
  return rustUnitsOf(parse(source).rootNode, source, file, minNodes);
}

/** The single unit named `name`. */
function unit(all: Unit[], name: string): Unit {
  const found = all.filter((u) => u.name === name);
  if (found.length !== 1 || !found[0]) throw new Error(`expected one unit named ${name}`);
  return found[0];
}

/** The labels of the body of the first function item of `source`. */
function labelsOf(source: string): string[] {
  const fn = parse(source).rootNode.descendantsOfType("function_item")[0];
  const body = fn?.childForFieldName("body");
  if (!body) throw new Error("no function body in the sample");
  return normaliseRust(body).labels;
}

describe("the language table", () => {
  test("one table maps a file extension to its reader", () => {
    expect(languageOfPath("src/a.rs")?.name).toBe("rust");
    expect(languageOfPath("src/a.ts")?.name).toBe("typescript");
    expect(languageOfPath("src/a.mjs")?.name).toBe("typescript");
    expect(languageOfPath("src/a.py")).toBeUndefined();
    expect(languageOfPath("Makefile")).toBeUndefined();
    expect(Object.keys(LANGUAGES).sort()).toEqual(["cpp", "rust", "typescript"]);
  });
});

describe("rust units: which items are units", () => {
  const SOURCE = `
pub fn free(a: i32) -> i32 { a + 1 }

struct Counter { n: u32 }

impl Counter {
    pub fn bump(&mut self, by: u32) { self.n += by; }
    fn private(&self) -> u32 { self.n }
}

impl fmt::Display for Counter {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { write!(f, "{}", self.n) }
}

pub trait Shape {
    fn area(&self) -> f64;
    fn describe(&self) -> String { format!("area {}", self.area()) }
}

fn outer() {
    fn inner(x: i32) -> i32 { x * 2 }
    let add = |a: i32, b: i32| a + b;
    let _ = inner(add(1, 2));
    run(|| 5);
}
`;

  test("a free fn, a method, a trait impl method, a trait default and nested items", () => {
    const all = units(SOURCE);
    expect(all.map((u) => `${u.container}|${u.name}|${u.kind}`).sort()).toEqual(
      [
        "|free|function",
        "Counter|bump|method",
        "Counter|private|method",
        "Counter as fmt::Display|fmt|method",
        "Shape|describe|method",
        "|outer|function",
        "|inner|local",
        "|add|closure",
      ].sort(),
    );
  });

  test("a trait method with no body and a closure that is not bound with let are no units", () => {
    const names = units(SOURCE).map((u) => u.name);
    expect(names).not.toContain("area");
    expect(names).toHaveLength(8);
  });

  test("a generic impl keeps the type text as the container", () => {
    const all = units("impl<T: Clone> Stack<T> { fn top(&self) -> T { self.items[0].clone() } }");
    expect(unit(all, "top").container).toBe("Stack<T>");
  });

  test("a closure below minNodes is dropped, and a fn below minNodes is dropped", () => {
    expect(units(SOURCE, 50)).toEqual([]);
    const some = units(SOURCE, 5).map((u) => u.name);
    expect(some).toContain("fmt");
    expect(some).not.toContain("add");
  });

  test("a nested unit is a separate unit with its own range inside the outer range", () => {
    const all = units(SOURCE);
    const outer = unit(all, "outer");
    const inner = unit(all, "inner");
    expect(inner.startIndex).toBeGreaterThanOrEqual(outer.startIndex);
    expect(inner.endIndex).toBeLessThanOrEqual(outer.endIndex);
    expect(unit(all, "add").container).toBe("");
  });

  test("every unit is Rust and none is test code here", () => {
    for (const u of units(SOURCE)) {
      expect(u.language).toBe("rust");
      expect(u.test).toBe(false);
    }
  });
});

describe("rust units: the fields", () => {
  test("exported is any pub; a trait item takes the trait; a trait impl and a nested fn are not", () => {
    const all = units(`
pub fn a() { x(); }
pub(crate) fn b() { x(); }
pub(super) fn c() { x(); }
fn d() { x(); }
pub trait T { fn e(&self) { x(); } }
trait U { fn f(&self) { x(); } }
impl T for S { fn e(&self) { x(); } }
pub fn g() { fn h() { x(); } h(); }
`);
    const flags = Object.fromEntries(all.map((u) => [u.name, u.exported]));
    expect(flags).toEqual({
      a: true,
      b: true,
      c: true,
      d: false,
      e: false, // the last `e` wins in this map; the two are checked below
      f: false,
      g: true,
      h: false,
    });
    const es = all.filter((u) => u.name === "e").map((u) => [u.container, u.exported]);
    expect(es).toEqual([
      ["T", true],
      ["S as T", false],
    ]);
  });

  test("doc is the /// lines above, up to the first heading, and not a plain comment", () => {
    const all = units(`
/// First line.
/// Second line.
///
/// # Examples
/// let x = 1;
#[inline]
// a plain comment
pub fn documented() { x(); }

// not a doc
pub fn plain() { x(); }

//// four slashes are not a doc
pub fn four() { x(); }
`);
    expect(unit(all, "documented").doc).toBe("First line. Second line.");
    expect(unit(all, "plain").doc).toBe("");
    expect(unit(all, "four").doc).toBe("");
  });

  test("doc is cut to 160 characters", () => {
    const long = "word ".repeat(60);
    expect(unit(units(`/// ${long}\nfn f() { x(); }`), "f").doc).toHaveLength(160);
  });

  test("async, and the parameter count without self", () => {
    const all = units(`
impl S {
    pub async fn load(&self, a: i32, (b, c): (i32, i32)) { x(); }
    fn noargs(&mut self) { x(); }
    fn assoc(a: i32) { x(); }
}
fn closure_host() { let f = async move |a, b, c| { x(); }; let g = || { x(); }; }
`);
    expect(unit(all, "load")).toMatchObject({ async: true, params: 2 });
    expect(unit(all, "noargs")).toMatchObject({ async: false, params: 0 });
    expect(unit(all, "assoc").params).toBe(1);
    expect(unit(all, "f")).toMatchObject({ kind: "closure", params: 3 });
    expect(unit(all, "g").params).toBe(0);
  });

  test("the line range starts at the first attribute and not at the doc comment", () => {
    const all = units(`// line 1
/// doc
#[inline]
#[must_use]
pub fn attributed(
    a: i32,
) -> i32 {
    a + 1
}
`);
    const u = unit(all, "attributed");
    expect(u.startLine).toBe(3);
    expect(u.endLine).toBe(9);
    expect(u.loc).toBe(7);
  });
});

describe("rust units: test code", () => {
  const SOURCE = `
pub fn product() { x(); }

#[test]
fn plain_test() { x(); }

#[tokio::test]
async fn async_test() { x(); }

#[cfg(test)]
mod tests {
    use super::*;
    fn helper() { x(); }
    #[test]
    fn inside() { x(); }
}

#[cfg(all(test, feature = "x"))]
fn gated() { x(); }

#[cfg(not(test))]
fn production_only() { x(); }

#[cfg_attr(test, derive(Debug))]
fn attr_only() { x(); }

impl S {
    #[cfg(test)]
    fn method_in_test() { x(); }
    fn method() { x(); }
}
`;

  test("a unit under #[test], #[cfg(test)] or a test attribute is marked", () => {
    const marks = Object.fromEntries(units(SOURCE).map((u) => [u.name, u.test]));
    expect(marks).toEqual({
      product: false,
      plain_test: true,
      async_test: true,
      helper: true,
      inside: true,
      gated: true,
      production_only: false,
      attr_only: false,
      method_in_test: true,
      method: false,
    });
  });

  test("an inner #![cfg(test)] marks the whole file", () => {
    const all = units("#![cfg(test)]\nfn a() { x(); }\nfn b() { x(); }");
    expect(all.map((u) => u.test)).toEqual([true, true]);
  });

  test("a mod that is declared with #[cfg(test)] and no body names its files", () => {
    const root = parse(
      "#[cfg(test)]\nmod tests;\nmod real;\n#[cfg(test)]\nmod inline { fn a() {} }",
    ).rootNode;
    expect(outOfLineTestModules(root, "src/lib.rs")).toEqual(["src/tests.rs", "src/tests/mod.rs"]);
    expect(outOfLineTestModules(root, "src/a/mod.rs")).toEqual([
      "src/a/tests.rs",
      "src/a/tests/mod.rs",
    ]);
    expect(outOfLineTestModules(root, "src/a/b.rs")).toEqual([
      "src/a/b/tests.rs",
      "src/a/b/tests/mod.rs",
    ]);
  });

  test("the path rule marks tests/, benches/ and tests.rs", () => {
    for (const path of [
      "tests/a.rs",
      "crate/tests/a/b.rs",
      "benches/x.rs",
      "src/tests.rs",
      "src/a_test.rs",
    ]) {
      expect(isTestPath(path)).toBe(true);
    }
    for (const path of ["src/lib.rs", "src/contests.rs", "src/attests/a.rs"]) {
      expect(isTestPath(path)).toBe(false);
    }
  });
});

describe("rust normal form: what is erased", () => {
  const BASE = `fn f(items: &[Item]) -> u32 {
    let mut total = 0;
    for item in items {
        if item.price > 10 && item.ok { total += item.price * 2; }
    }
    total
}`;

  test("renamed names, changed literals, other types, lifetimes, attributes and comments", () => {
    const renamed = `fn g<'a>(rows: &'a [Row<'a>]) -> u64 {
    // a comment
    #[allow(unused)]
    let mut sum: u64 = 5;
    /* block */
    for row in rows {
        if row.cost > 99 && row.good { sum += row.cost * 7; }
    }
    sum
}`;
    expect(labelsOf(renamed)).toEqual(labelsOf(BASE));
  });

  test("parentheses and casts to another type give the same labels", () => {
    expect(labelsOf("fn f(a: i32) -> i64 { (a as i64) + 1 }")).toEqual(
      labelsOf("fn f(a: i32) -> i64 { a as u8 + 1 }"),
    );
  });

  test("a loop label gives no label", () => {
    expect(labelsOf("fn f() { 'outer: loop { break 'outer; } }")).toEqual(
      labelsOf("fn f() { 'x: loop { break 'x; } }"),
    );
  });

  test("operators stay: binary, compound and unary", () => {
    expect(labelsOf("fn f(a: i32, b: i32) -> i32 { a + b }")).not.toEqual(
      labelsOf("fn f(a: i32, b: i32) -> i32 { a - b }"),
    );
    expect(labelsOf("fn f(mut a: i32) { a += 1; }")).not.toEqual(
      labelsOf("fn f(mut a: i32) { a -= 1; }"),
    );
    const neg = labelsOf("fn f(a: i32) -> i32 { -a }");
    const not = labelsOf("fn f(a: bool) -> bool { !a }");
    const deref = labelsOf("fn f(a: &i32) -> i32 { *a }");
    expect(new Set([neg.join(), not.join(), deref.join()]).size).toBe(3);
  });

  test("names give ID and literals give LIT, and the walk is pre-order", () => {
    expect(labelsOf("fn f(a: i32) -> i32 { a + 1 }")).toEqual([
      "block",
      "binary_expression:+",
      "ID",
      "LIT",
    ]);
  });
});

describe("rust normal form: macro calls", () => {
  test("the macro name stays, and the arguments are read token by token", () => {
    expect(labelsOf("fn f(a: i32) { vec![1, 2]; }")).toEqual([
      "block",
      "expression_statement",
      "macro_invocation:vec",
      "token_tree",
      "LIT",
      "tt:,",
      "LIT",
    ]);
  });

  test("assert with == and assert with != differ", () => {
    expect(labelsOf("fn f(a: i32, b: i32) { assert!(a == b); }")).not.toEqual(
      labelsOf("fn f(a: i32, b: i32) { assert!(a != b); }"),
    );
  });

  test("vec, format and assert differ; the same macro with other names and literals is equal", () => {
    const v = labelsOf("fn f(a: i32) { vec![a, a]; }").join();
    const f = labelsOf("fn f(a: i32) { format!(a, a); }").join();
    expect(v).not.toEqual(f);
    expect(labelsOf('fn f(a: i32) { format!("{} {}", a, 3); }')).toEqual(
      labelsOf('fn g(z: i32) { format!("x {}", z, 9); }'),
    );
  });

  test("the path of a macro keeps its last segment", () => {
    expect(labelsOf("fn f() { log::info!(1); }")[2]).toBe("macro_invocation:info");
  });
});
