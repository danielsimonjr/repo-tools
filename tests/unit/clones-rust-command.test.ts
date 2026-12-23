/**
 * `repo-tools clones` on Rust repositories (design sections 17.3, 17.9 and 17.11), end to end: a
 * crate with no package.json, an exact pair, a renamed pair, a near pair and a control that must not
 * match; the discovery rules; the test-code rule; and the report of unreferenced public functions.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { cli, read, removeTrees, trackAll, tree } from "./docs-helpers.ts";

afterAll(removeTrees, 30_000);

/** The original: totals the orders and skips the empty ones. */
const ORDERS = `pub fn summarise_orders(orders: &[Order], tax_rate: f64) -> Summary {
    let mut total = 0.0;
    let mut count = 0;
    let mut skipped: Vec<String> = Vec::new();
    for order in orders {
        if order.items.is_empty() {
            skipped.push(order.id.clone());
            continue;
        }
        let mut subtotal = 0.0;
        for item in &order.items {
            if item.price > 0.0 && item.quantity > 0 {
                subtotal += item.price * item.quantity as f64;
            }
        }
        total += subtotal + subtotal * tax_rate;
        count += 1;
    }
    Summary { total, count, skipped }
}
`;

/** The exact copy: the same text under another name, so the text hash is equal too. */
const ORDERS_TWIN = ORDERS.replace("summarise_orders", "summarise_orders_again");

/** The near copy: one more branch and other names. */
const REFUNDS = `pub fn summarise_refunds(refunds: &[Refund], fee: f64) -> Summary {
    let mut total = 0.0;
    let mut count = 0;
    let mut skipped: Vec<String> = Vec::new();
    for refund in refunds {
        if refund.items.is_empty() {
            skipped.push(refund.id.clone());
            continue;
        }
        if refund.cancelled {
            println!("cancelled {}", refund.id);
            continue;
        }
        let mut subtotal = 0.0;
        for item in &refund.items {
            if item.price > 0.0 && item.quantity > 0 {
                subtotal += item.price * item.quantity as f64;
            }
        }
        total += subtotal + subtotal * fee;
        count += 1;
    }
    Summary { total, count, skipped }
}
`;

/** One half of the renamed pair. */
const HEADER = `pub fn parse_header(line: &str) -> Result<Header, ParseError> {
    let mut parts = line.split(':');
    let name = match parts.next() {
        Some(n) if !n.is_empty() => n.trim().to_string(),
        _ => return Err(ParseError::Missing(0)),
    };
    let value = match parts.next() {
        Some(v) => v.trim().to_string(),
        None => return Err(ParseError::Missing(1)),
    };
    let mut flags = Vec::new();
    for word in value.split(',') {
        if word.starts_with('x') && word.len() > 2 {
            flags.push(word.to_uppercase());
        }
    }
    if flags.len() > 8 {
        return Err(ParseError::TooMany(flags.len()));
    }
    Ok(Header { name, value, flags })
}
`;

/** The other half: other names, literals and types, a lifetime, an attribute and a comment. */
const BANNER = `// Reads the banner.
#[must_use]
pub fn read_banner<'a>(text: &'a str) -> Result<Banner, BannerError> {
    let mut pieces = text.split('=');
    let title = match pieces.next() {
        Some(t) if !t.is_empty() => t.trim().to_string(),
        _ => return Err(BannerError::Absent(7)),
    };
    let body = match pieces.next() {
        Some(b) => b.trim().to_string(),
        None => return Err(BannerError::Absent(9)),
    };
    let mut marks = Vec::new();
    for token in body.split(';') {
        if token.starts_with('q') && token.len() > 5 {
            marks.push(token.to_lowercase());
        }
    }
    if marks.len() > 3 {
        return Err(BannerError::Excess(marks.len()));
    }
    Ok(Banner { title, body, marks })
}
`;

/** The control: another shape, so it must be in no group and no pair. */
const CONTROL = `pub fn drain_queue(queue: &mut VecDeque<Job>, budget: usize) -> usize {
    let mut done = 0;
    let mut spent = 0;
    while let Some(job) = queue.pop_front() {
        match job.kind {
            Kind::Light => done += 1,
            Kind::Heavy => {
                if budget < spent + job.cost {
                    queue.push_front(job);
                    break;
                }
                spent += job.cost;
                done += 1;
            }
            Kind::Batch(n) => {
                let mut left = n;
                while left > 0 && spent < budget {
                    spent += 1;
                    left -= 1;
                }
                done += n - left;
            }
        }
    }
    done
}
`;

/** A balanced block of statements that is long enough to be a unit under --min-nodes=30. */
const FILLER = `    let mut done = 0;
    let mut spent = 0;
    for step in 0..a.len() {
        if step % 2 == 0 && done < spent {
            done += step * 3;
        } else {
            spent += done + 1;
        }
    }
    println!("{} {}", done, spent);
`;

/** A crate with every family of functions. */
function crate(extra: Record<string, string> = {}): string {
  const root = tree({
    "Cargo.toml": '[package]\nname = "demo"\nversion = "0.1.0"\n',
    "src/orders.rs": ORDERS,
    "src/twin.rs": ORDERS_TWIN,
    "src/refunds.rs": REFUNDS,
    "src/header.rs": HEADER,
    "src/banner.rs": BANNER,
    "src/control.rs": CONTROL,
    ...extra,
  });
  trackAll(root);
  return root;
}

type Record_ = Record<string, unknown>;

/** The inventory of a run: one object for each unit. */
function inventory(root: string, out = "out"): Record_[] {
  return read(root, `${out}/inventory.jsonl`)
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record_);
}

/** The id of the unit named `name`. */
function idOf(units: Record_[], name: string): number {
  const found = units.find((u) => u.name === name);
  if (!found) throw new Error(`no unit named ${name}`);
  return found.id as number;
}

/** The parsed `clones.json` of a run. */
function clones(
  root: string,
  out = "out",
): {
  exactGroups: number[][];
  textGroups: number[][];
  near: Array<{ a: number; b: number; jStruct: number }>;
  unreferencedCandidates?: number[];
} {
  return JSON.parse(read(root, `${out}/clones.json`));
}

const FLAGS = ["--min-nodes=30", "--out=out"];

describe("clones on a Rust crate: the four planted pairs", () => {
  test("a crate with no package.json reads its src folder and finds each pair", async () => {
    const root = crate();
    const result = await cli(["clones", root, ...FLAGS]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("files=6 parseErrors=0");
    const units = inventory(root);
    const id = (name: string) => idOf(units, name);
    const result_ = clones(root);

    // Exact pair: the same text. Renamed pair: the same labels, other text.
    const exact = result_.exactGroups.map((g) => [...g].sort((a, b) => a - b));
    expect(exact).toContainEqual(
      [id("summarise_orders"), id("summarise_orders_again")].sort((a, b) => a - b),
    );
    expect(exact).toContainEqual([id("parse_header"), id("read_banner")].sort((a, b) => a - b));
    expect(result_.textGroups).toEqual([
      [id("summarise_orders"), id("summarise_orders_again")].sort((a, b) => a - b),
    ]);

    // Near pair: one more branch. The score is below 1 and above the threshold.
    const near = result_.near.find(
      (p) =>
        [p.a, p.b].includes(id("summarise_refunds")) && [p.a, p.b].includes(id("summarise_orders")),
    );
    expect(near).toBeDefined();
    expect(near?.jStruct).toBeGreaterThanOrEqual(0.6);
    expect(near?.jStruct).toBeLessThan(1);

    // The control is in no group and no pair.
    const control = id("drain_queue");
    expect(exact.flat()).not.toContain(control);
    expect(result_.near.some((p) => p.a === control || p.b === control)).toBe(false);
  });

  test("the inventory holds the Rust fields: kind, doc, exported, async, params", async () => {
    const root = crate({
      "src/shapes.rs": `pub struct Circle { r: f64 }
impl Circle {
    /// The area of the circle.
    pub async fn area_report(&self, scale: f64, label: &str) -> String {
${FILLER.trimEnd()}
        String::new()
    }
}
`,
    });
    await cli(["clones", root, ...FLAGS]);
    const units = inventory(root);
    const found = units.find((u) => u.name === "area_report");
    expect(found).toMatchObject({
      file: "src/shapes.rs",
      container: "Circle",
      kind: "method",
      exported: true,
      async: true,
      params: 2,
      doc: "The area of the circle.",
      startLine: 3 + 1,
    });
    expect(found).not.toHaveProperty("test");
  });

  test("the output is the same bytes on a second run", async () => {
    const root = crate();
    await cli(["clones", root, ...FLAGS]);
    const first = [read(root, "out/inventory.jsonl"), read(root, "out/clones.json")];
    await cli(["clones", root, "--min-nodes=30", "--out=out2"]);
    expect([read(root, "out2/inventory.jsonl"), read(root, "out2/clones.json")]).toEqual(first);
  });
});

describe("clones on a Rust crate: discovery", () => {
  test("auto reads the src folder of each crate of a workspace and skips target, tests and benches", async () => {
    const root = tree({
      "Cargo.toml": '[workspace]\nmembers = ["crates/a", "crates/b"]\n',
      "crates/a/Cargo.toml": '[package]\nname = "a"\n',
      "crates/a/src/lib.rs": ORDERS,
      "crates/a/tests/it.rs": ORDERS.replace("summarise_orders", "in_tests"),
      "crates/a/benches/b.rs": ORDERS.replace("summarise_orders", "in_benches"),
      "crates/a/examples/e.rs": ORDERS.replace("summarise_orders", "in_examples"),
      "crates/b/Cargo.toml": '[package]\nname = "b"\n',
      "crates/b/src/lib.rs": HEADER,
      "target/debug/build/gen.rs": ORDERS.replace("summarise_orders", "in_target"),
      "build.rs": ORDERS.replace("summarise_orders", "in_build_script"),
    });
    trackAll(root);
    const result = await cli(["clones", root, ...FLAGS]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("files=2 ");
    expect(
      inventory(root)
        .map((u) => u.name)
        .sort(),
    ).toEqual(["parse_header", "summarise_orders"]);
  });

  test("a crate in a tests folder is not in the src area, so auto skips it", async () => {
    const root = tree({
      "Cargo.toml": '[package]\nname = "a"\n',
      "src/lib.rs": ORDERS,
      "tests/fixtures/sample/Cargo.toml": '[package]\nname = "sample"\n',
      "tests/fixtures/sample/src/lib.rs": HEADER,
    });
    trackAll(root);
    const result = await cli(["clones", root, ...FLAGS]);
    expect(result.out).toContain("files=1 ");
    expect(inventory(root).map((u) => u.name)).toEqual(["summarise_orders"]);
  });

  test("target is skipped when the folder is not tracked and the walk finds the files", async () => {
    const root = tree({
      "Cargo.toml": '[package]\nname = "a"\n',
      "src/lib.rs": ORDERS,
      "src/target/gen.rs": ORDERS.replace("summarise_orders", "in_src_target"),
    });
    const result = await cli(["clones", root, ...FLAGS]);
    expect(result.code).toBe(0);
    expect(inventory(root).map((u) => u.name)).toEqual(["summarise_orders"]);
  });

  test("a repository with no Cargo.toml: auto falls back to the src area, --src takes a folder", async () => {
    const root = tree({ "lib/a.rs": ORDERS, "lib/b.rs": HEADER, "tests/c.rs": CONTROL });
    trackAll(root);
    const auto = await cli(["clones", root, ...FLAGS]);
    expect(auto.code).toBe(0);
    expect(auto.out).toContain("files=2 ");
    const listed = await cli(["clones", root, "--src=lib", ...FLAGS]);
    expect(listed.out).toContain("files=2 ");
    const everything = await cli(["clones", root, "--src=.", ...FLAGS]);
    expect(everything.out).toContain("files=3 ");
  });

  test("a TypeScript file and a Rust file in one repository are both read and never paired", async () => {
    const root = crate({
      "web/index.ts": `export function totals(rows: Row[]): number {
  let sum = 0;
  for (const row of rows) { if (row.ok && row.value > 0) { sum += row.value * 2; } }
  return sum;
}
`,
    });
    const result = await cli(["clones", root, "--src=.", "--min-nodes=10", "--out=out"]);
    expect(result.code).toBe(0);
    const units = inventory(root);
    expect(units.some((u) => u.file === "web/index.ts")).toBe(true);
    expect(units.some((u) => u.file === "src/orders.rs")).toBe(true);
    const files = (ids: number[]) => ids.map((i) => units[i]?.file as string);
    for (const group of clones(root).exactGroups) {
      expect(new Set(files(group).map((f) => f.slice(f.lastIndexOf(".")))).size).toBe(1);
    }
  });

  test("a repository with no source of a language of the table names every language", async () => {
    const root = tree({ "README.md": "# nothing\n" });
    trackAll(root);
    const result = await cli(["clones", root]);
    expect(result.code).toBe(1);
    expect(result.err).toContain("no TypeScript, JavaScript, Rust, C or C++ file in the src area");
  });
});

describe("clones on a Rust crate: test code", () => {
  const WITH_TESTS = `${ORDERS}
#[cfg(test)]
mod tests {
    use super::*;
${HEADER.replace("pub fn parse_header", "fn helper_in_tests")}
    #[test]
    fn a_test() {
${FILLER.trimEnd()}
    }
}

#[test]
fn top_level_test() {
${FILLER.trimEnd()}
}
`;

  test("test code is left out by default and the summary counts it", async () => {
    const root = tree({ "Cargo.toml": '[package]\nname = "a"\n', "src/lib.rs": WITH_TESTS });
    trackAll(root);
    const result = await cli(["clones", root, ...FLAGS]);
    expect(inventory(root).map((u) => u.name)).toEqual(["summarise_orders"]);
    expect(result.out).toContain("test units left out=3");
  });

  test("--include-tests and the includeTests key keep it and mark it", async () => {
    const root = tree({ "Cargo.toml": '[package]\nname = "a"\n', "src/lib.rs": WITH_TESTS });
    trackAll(root);
    await cli(["clones", root, "--include-tests", ...FLAGS]);
    const units = inventory(root);
    expect(units.map((u) => [u.name, u.test])).toEqual([
      ["summarise_orders", undefined],
      ["helper_in_tests", true],
      ["a_test", true],
      ["top_level_test", true],
    ]);
    const root2 = tree({
      "Cargo.toml": '[package]\nname = "a"\n',
      "src/lib.rs": WITH_TESTS,
      "repo-tools.config.json": JSON.stringify({ clones: { includeTests: true } }),
    });
    trackAll(root2);
    const result = await cli(["clones", root2, ...FLAGS]);
    expect(result.out).not.toContain("left out");
    expect(inventory(root2)).toHaveLength(4);
  });

  test("a file that a #[cfg(test)] mod declaration names is test code", async () => {
    const root = tree({
      "Cargo.toml": '[package]\nname = "a"\n',
      "src/lib.rs": `${ORDERS}\n#[cfg(test)]\nmod tests;\n`,
      "src/tests.rs": HEADER,
    });
    trackAll(root);
    const result = await cli(["clones", root, ...FLAGS]);
    expect(inventory(root).map((u) => u.name)).toEqual(["summarise_orders"]);
    expect(result.out).toContain("test units left out=1");
    await cli(["clones", root, "--include-tests", "--min-nodes=30", "--out=out2"]);
    expect(inventory(root, "out2").find((u) => u.name === "parse_header")?.test).toBe(true);
  });

  test("a file below tests/ is test code when --src names it", async () => {
    const root = tree({ "tests/it.rs": HEADER, "src/lib.rs": ORDERS });
    trackAll(root);
    const result = await cli(["clones", root, "--src=.", ...FLAGS]);
    expect(inventory(root).map((u) => u.name)).toEqual(["summarise_orders"]);
    expect(result.out).toContain("test units left out=1");
  });
});

describe("clones on a Rust crate: unreferenced public functions", () => {
  const LIB = `${ORDERS}
pub fn lonely_report(a: &str) -> usize {
${FILLER.trimEnd()}
    a.len()
}

pub fn named_in_a_document(a: &str) -> usize {
${FILLER.trimEnd()}
    a.len()
}

pub fn named_in_a_test(a: &str) -> usize {
${FILLER.trimEnd()}
    a.len()
}

pub fn named_in_a_binding(a: &str) -> usize {
${FILLER.trimEnd()}
    a.len()
}

fn private_and_unused(a: &str) -> usize {
${FILLER.trimEnd()}
    a.len()
}

pub(crate) fn crate_visible_and_unused(a: &str) -> usize {
${FILLER.trimEnd()}
    a.len()
}
`;

  /** The repository: only \`summarise_orders\` is named by the entry point. */
  function repoWithReferences(track = true): string {
    const root = tree({
      "Cargo.toml": '[package]\nname = "a"\n',
      "src/lib.rs": LIB,
      "src/main.rs": "fn main() { let _ = summarise_orders(&[], 1.0); }\n",
      "docs/guide.md": "Call `named_in_a_document` first.\n",
      "tests/it.rs": '#[test]\nfn it() { named_in_a_test("x"); }\n',
      "bindings/py/lib.py": "def go():\n    return native.named_in_a_binding('x')\n",
    });
    if (track) trackAll(root);
    return root;
  }

  test("the flag lists the public functions whose name occurs once in the repository", async () => {
    const root = repoWithReferences();
    const result = await cli(["clones", root, "--unreferenced", ...FLAGS]);
    expect(result.code).toBe(0);
    const units = inventory(root);
    const candidates = clones(root).unreferencedCandidates ?? [];
    const names = candidates.map((i) => units[i]?.name);
    expect(names).toEqual(["lonely_report", "crate_visible_and_unused"]);
    expect(result.out).toContain("unreferenced public functions (candidates)=2");
  });

  test("the output folder of the run is not searched, so a second run gives the same list", async () => {
    const root = repoWithReferences(false);
    const first = await cli(["clones", root, "--unreferenced", ...FLAGS]);
    const second = await cli(["clones", root, "--unreferenced", ...FLAGS]);
    expect(first.out).toContain("unreferenced public functions (candidates)=2");
    expect(second.out).toContain("unreferenced public functions (candidates)=2");
  });

  test("without the flag the key and the summary line are absent", async () => {
    const root = repoWithReferences();
    const result = await cli(["clones", root, ...FLAGS]);
    expect(read(root, "out/clones.json")).not.toContain("unreferenced");
    expect(result.out).not.toContain("unreferenced");
  });

  test("a file over searchMaxBytes is not searched and the summary says so", async () => {
    const root = repoWithReferences();
    const result = await cli(["clones", root, "--unreferenced", "--search-max-bytes=20", ...FLAGS]);
    expect(result.out).toMatch(/not searched \(over 20 bytes\)=\d+/);
  });
});
