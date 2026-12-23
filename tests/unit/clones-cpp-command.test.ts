/**
 * `repo-tools clones` on C and C++ repositories (design sections 17.3, 17.11 and 17.12), end to end:
 * an exact pair, a renamed pair, a near pair and a control; the census rules (vendored folders, the
 * config suffixes and test folders); the count of files and functions with a parse error; the macros
 * of the config; and the report of unreferenced public functions with the header as no use.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { cli, read, removeTrees, trackAll, tree } from "./docs-helpers.ts";

afterAll(removeTrees, 30_000);

/** The original: totals the orders and skips the empty ones. */
const ORDERS = `Summary summariseOrders(const std::vector<Order>& orders, double taxRate) {
    double total = 0.0;
    int count = 0;
    std::vector<std::string> skipped;
    for (const auto& order : orders) {
        if (order.items.empty()) {
            skipped.push_back(order.id);
            continue;
        }
        double subtotal = 0.0;
        for (const auto& item : order.items) {
            if (item.price > 0.0 && item.quantity > 0) {
                subtotal += item.price * item.quantity;
            }
        }
        total += subtotal + subtotal * taxRate;
        count += 1;
    }
    return Summary{total, count, skipped};
}
`;

/** The renamed copy: other names, literals and types, a comment, the same shape and the same passing. */
const TALLY = `// Tallies the entries.
Totals tally(const std::list<Entry>& entries, float rate) {
    float sum = 1.5;
    long n = 7;
    std::list<Label> dropped;
    for (const auto& entry : entries) {
        if (entry.rows.empty()) {
            dropped.push_back(entry.key);
            continue;
        }
        float part = 2.5;
        for (const auto& row : entry.rows) {
            if (row.cost > 3.0 && row.units > 9) {
                part += row.cost * row.units;
            }
        }
        sum += part + part * rate;
        n += 8;
    }
    return Totals{sum, n, dropped};
}
`;

/** The near copy: one more branch and other names. */
const REFUNDS = `Summary summariseRefunds(const std::vector<Refund>& refunds, double fee) {
    double total = 0.0;
    int count = 0;
    std::vector<std::string> skipped;
    for (const auto& refund : refunds) {
        if (refund.items.empty()) {
            skipped.push_back(refund.id);
            continue;
        }
        if (refund.cancelled) {
            std::cout << "cancelled " << refund.id << std::endl;
            continue;
        }
        double subtotal = 0.0;
        for (const auto& item : refund.items) {
            if (item.price > 0.0 && item.quantity > 0) {
                subtotal += item.price * item.quantity;
            }
        }
        total += subtotal + subtotal * fee;
        count += 1;
    }
    return Summary{total, count, skipped};
}
`;

/** The control: another shape, so it must be in no group and no pair. */
const CONTROL = `size_t drainQueue(std::deque<Job>& queue, size_t budget) {
    size_t done = 0;
    size_t spent = 0;
    while (!queue.empty()) {
        Job job = queue.front();
        queue.pop_front();
        switch (job.kind) {
            case Kind::Light:
                done += 1;
                break;
            case Kind::Heavy:
                if (budget < spent + job.cost) {
                    queue.push_front(job);
                    return done;
                }
                spent += job.cost;
                done += 1;
                break;
            default:
                for (size_t left = job.count; left > 0 && spent < budget; --left) {
                    spent += 1;
                }
        }
    }
    return done;
}
`;

/** The same text as ORDERS with the parameters passed by value: the passing differs, so the group splits. */
const ORDERS_BY_VALUE = ORDERS.replace(
  "const std::vector<Order>& orders",
  "std::vector<Order> orders",
).replace("summariseOrders", "summariseOrdersCopy");

/** A repository with every family of functions. */
function repo(extra: Record<string, string> = {}): string {
  const root = tree({
    "src/orders.cpp": ORDERS,
    "src/tally.cpp": TALLY,
    "src/refunds.cpp": REFUNDS,
    "src/control.cpp": CONTROL,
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

describe("clones on a C++ repository: the planted pairs", () => {
  test("an exact pair, a renamed pair, a near pair and a control", async () => {
    const root = repo();
    const result = await cli(["clones", root, ...FLAGS]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("files=4 parseErrors=0 units(minNodes=30)=4");
    expect(result.out).toContain("functions with a parse error=0");
    const units = inventory(root);
    const id = (name: string) => idOf(units, name);
    const found = clones(root);

    // The renamed pair: the same labels, other text, so it is an exact group and no text group.
    const exact = found.exactGroups.map((g) => [...g].sort((a, b) => a - b));
    expect(exact).toContainEqual([id("summariseOrders"), id("tally")].sort((a, b) => a - b));
    expect(found.textGroups).toEqual([]);

    // The near pair: one more branch. The score is below 1 and above the threshold.
    const near = found.near.find(
      (p) =>
        [p.a, p.b].includes(id("summariseRefunds")) && [p.a, p.b].includes(id("summariseOrders")),
    );
    expect(near).toBeDefined();
    expect(near?.jStruct).toBeGreaterThanOrEqual(0.6);
    expect(near?.jStruct).toBeLessThan(1);

    // The control is in no group and no pair.
    const control = id("drainQueue");
    expect(exact.flat()).not.toContain(control);
    expect(found.near.some((p) => p.a === control || p.b === control)).toBe(false);
  });

  test("the same text under another name is an exact group and a text group", async () => {
    const root = repo({
      "src/twin.cpp": ORDERS.replace("summariseOrders", "summariseOrdersAgain"),
    });
    await cli(["clones", root, ...FLAGS]);
    const units = inventory(root);
    const found = clones(root);
    expect(found.textGroups).toEqual([
      [idOf(units, "summariseOrders"), idOf(units, "summariseOrdersAgain")],
    ]);
  });

  test("a difference in how the parameters pass splits the exact group and leaves the near pair", async () => {
    const root = repo({ "src/copy.cpp": ORDERS_BY_VALUE });
    await cli(["clones", root, ...FLAGS]);
    const units = inventory(root);
    const found = clones(root);
    const copy = idOf(units, "summariseOrdersCopy");
    expect(found.exactGroups.flat()).not.toContain(copy);
    const pair = found.near.find(
      (p) => [p.a, p.b].includes(copy) && [p.a, p.b].includes(idOf(units, "summariseOrders")),
    );
    expect(pair?.jStruct).toBeGreaterThanOrEqual(0.6);
  });

  test("the inventory holds the C++ fields: kind, container, exported, params, doc and lines", async () => {
    const root = repo({
      "src/shapes.cpp": `namespace geo {
class Circle {
public:
    /// The area of the circle, scaled.
    double areaReport(double scale, const std::string& label) const {
${ORDERS.split("\n")
  .slice(1, -3)
  .map((l) => `    ${l}`)
  .join("\n")}
        return 0.0;
    }
};
}
`,
    });
    await cli(["clones", root, "--min-nodes=20", "--out=out"]);
    const found = inventory(root).find((u) => u.name === "areaReport");
    expect(found).toMatchObject({
      file: "src/shapes.cpp",
      container: "geo::Circle",
      kind: "method",
      exported: true,
      async: false,
      params: 2,
      doc: "The area of the circle, scaled.",
      startLine: 5,
    });
    expect(found).not.toHaveProperty("test");
    expect(found).not.toHaveProperty("parseError");
  });

  test("the output is the same bytes on a second run", async () => {
    const root = repo();
    await cli(["clones", root, ...FLAGS]);
    const first = [read(root, "out/inventory.jsonl"), read(root, "out/clones.json")];
    await cli(["clones", root, "--min-nodes=30", "--out=out2"]);
    expect([read(root, "out2/inventory.jsonl"), read(root, "out2/clones.json")]).toEqual(first);
  });
});

describe("clones on a C++ repository: the census", () => {
  test("a vendored folder, a test file and the languages of one repository", async () => {
    const root = repo({
      "third_party/lib/vendored.cpp": ORDERS.replace("summariseOrders", "vendoredCopy"),
      "src/chrono_thirdparty/x.cpp": ORDERS.replace("summariseOrders", "vendoredByName"),
      "tests/orders_test.cpp": ORDERS.replace("summariseOrders", "inTests"),
      "src/list_test.cc": ORDERS.replace("summariseOrders", "inTestName"),
      "src/plain.c":
        "int csum(const int *p, int n) {\n  int t = 0;\n  for (int i = 0; i < n; i++) { t += p[i]; }\n  return t;\n}\n",
      "src/types.rs": "pub fn rust_fn(a: i32) -> i32 { a + 1 }\n",
    });
    const result = await cli(["clones", root, "--min-nodes=1", "--out=out"]);
    expect(result.code).toBe(0);
    // `auto` reads the src area: the vendored folders are out of the census, and the test files are not in the src area.
    const names = inventory(root).map((u) => u.name);
    expect(names).toContain("csum");
    expect(names).toContain("rust_fn");
    expect(names).not.toContain("vendoredCopy");
    expect(names).not.toContain("vendoredByName");
    expect(names).not.toContain("inTests");
    expect(names).not.toContain("inTestName");
  });

  test("--src reads a test file as test code and leaves it out unless --include-tests", async () => {
    const root = repo({ "tests/orders_test.cpp": ORDERS.replace("summariseOrders", "inTests") });
    const left = await cli(["clones", root, "--src", "src", "tests", ...FLAGS]);
    expect(left.out).toContain("test units left out=1");
    expect(inventory(root).map((u) => u.name)).not.toContain("inTests");
    const kept = await cli([
      "clones",
      root,
      "--src",
      "src",
      "tests",
      "--include-tests",
      "--min-nodes=30",
      "--out=out3",
    ]);
    expect(kept.out).not.toContain("test units left out");
    expect(inventory(root, "out3").find((u) => u.name === "inTests")).toMatchObject({ test: true });
  });

  test("the config of map adds suffixes, test folders and vendored folders", async () => {
    const root = repo({
      "src/extra.cppx": ORDERS.replace("summariseOrders", "extraSuffix"),
      "spec/orders_spec.cpp": ORDERS.replace("summariseOrders", "inSpec"),
      "deps/lib.cpp": ORDERS.replace("summariseOrders", "inDeps"),
      "repo-tools.config.json": JSON.stringify({
        map: { sourceSuffixes: [".cppx"], tests: ["spec"], vendorDirs: ["deps"] },
      }),
    });
    const result = await cli(["clones", root, "--src=.", ...FLAGS]);
    expect(result.code).toBe(0);
    const names = inventory(root).map((u) => u.name);
    expect(names).toContain("extraSuffix");
    expect(names).not.toContain("inDeps");
    expect(names).not.toContain("inSpec");
    expect(result.out).toContain("test units left out=1");
  });
});

describe("clones on a C++ repository: parse errors and macros", () => {
  const WITH_API = `class MY_API Frame : public Base {
public:
    void MY_CALL ping(int a) { int t = a; t += 2; work(t); }
${CONTROL.replace("drainQueue", "run").replace(/^/gm, "    ").trimEnd()}
};
`;

  test("a file that cannot be read is counted and listed, and so are its functions", async () => {
    const root = repo({
      "src/broken.cpp":
        "int fine(int a) {\n  int t = 0;\n  for (int i = 0; i < a; i++) { t += i; }\n  return t;\n}\nint broken(int a) {\n  int t = ;\n  for (int i = 0; i < a; i++) { t += i; }\n  return t;\n}\n",
    });
    const result = await cli(["clones", root, "--min-nodes=10", "--out=out"]);
    expect(result.out).toContain("parseErrors=1");
    expect(result.out).toContain("files with a parse error (1 of 1):\n  src/broken.cpp");
    expect(result.out).toContain("functions with a parse error=1");
    const units = inventory(root);
    expect(units.find((u) => u.name === "broken")).toMatchObject({ parseError: true });
    expect(units.find((u) => u.name === "fine")).not.toHaveProperty("parseError");
  });

  test("an export macro that the heuristic cannot see is a parse error until the config names it", async () => {
    const root = repo({ "src/frame.h": WITH_API });
    const bare = await cli(["clones", root, "--min-nodes=10", "--out=out"]);
    expect(bare.out).toContain("src/frame.h");
    const flag = await cli(["clones", root, "--min-nodes=10", "--macros=MY_CALL", "--out=out2"]);
    expect(flag.out).toContain("parseErrors=0");
    expect(inventory(root, "out2").map((u) => `${u.container}|${u.name}`)).toContain("Frame|ping");
  });

  test("the macros key of the config does the same, and the flag overrides it", async () => {
    const root = repo({
      "src/frame.h": WITH_API,
      "repo-tools.config.json": JSON.stringify({ clones: { macros: ["MY_CALL"] } }),
    });
    const configured = await cli(["clones", root, "--min-nodes=10", "--out=out"]);
    expect(configured.out).toContain("parseErrors=0");
    const overridden = await cli([
      "clones",
      root,
      "--min-nodes=10",
      "--macros=OTHER",
      "--out=out2",
    ]);
    expect(overridden.out).toContain("src/frame.h");
  });

  test("a bad macro name is a usage error", async () => {
    const root = repo();
    const result = await cli(["clones", root, "--macros=A(B)"]);
    expect(result.code).toBe(2);
    expect(result.err).toContain("macro names");
  });

  test("a TypeScript run prints no line about functions with a parse error", async () => {
    const root = tree({
      "package.json": "{}",
      "src/a.ts": "export function a(x: number): number { return x + 1; }\n",
    });
    trackAll(root);
    const result = await cli(["clones", root, "--min-nodes=1"]);
    expect(result.code).toBe(0);
    expect(result.out).not.toContain("functions with a parse error");
  });
});

describe("clones on a C++ repository: unreferenced public functions", () => {
  const HEADER = `#pragma once
int unused_free(int a);
int used_free(int a);
inline int unused_inline(int a) { return a + 2; }
class Widget {
public:
    Widget(int a);
    ~Widget();
    virtual int area(int a) const;
    int metered(int a) const;
    bool operator==(const Widget& o) const;
    int shown(int a) { return a * 3; }
private:
    int hidden(int a) { return a * 4; }
    int secret(int a);
};
`;
  const SOURCE = `#include "widget.h"
int unused_free(int a) { return a + 1; }
int used_free(int a) { return a + 2; }
static int internal_fn(int a) { return a + 5; }
namespace { int anon_fn(int a) { return a + 6; } }
Widget::Widget(int a) { init(a); }
Widget::~Widget() { done(); }
int Widget::area(int a) const { return a + 7; }
int Widget::metered(int a) const { return a + 8; }
int Widget::secret(int a) { return a + 9; }
bool Widget::operator==(const Widget& o) const { return true; }
`;
  const MAIN = `#include "widget.h"
int main() { return used_free(2) + internal_fn(1) + anon_fn(1); }
`;

  /** A repository of the three files only, so no other function is a candidate. */
  function widgetRepo(main: string): string {
    const root = tree({ "src/widget.h": HEADER, "src/widget.cpp": SOURCE, "src/main.cpp": main });
    trackAll(root);
    return root;
  }

  test("the header declaration is no use; a public member defined out of line is listed, and a private, virtual, operator, constructor and main are not", async () => {
    const root = widgetRepo(MAIN);
    const result = await cli(["clones", root, "--min-nodes=1", "--unreferenced", "--out=out"]);
    expect(result.code).toBe(0);
    const units = inventory(root);
    const listed = (clones(root).unreferencedCandidates ?? []).map((id) => units[id]?.name);
    expect(listed).toEqual(["unused_free", "metered", "unused_inline", "shown"]);
    expect(result.out).toContain("unreferenced public functions (candidates)=4");
  });

  test("a call in another file is a use", async () => {
    const root = widgetRepo(
      `${MAIN}int other() { return unused_free(1) + unused_inline(2) + Widget(1).shown(3) + Widget(1).metered(4); }\n`,
    );
    await cli(["clones", root, "--min-nodes=1", "--unreferenced", "--out=out"]);
    const units = inventory(root);
    const listed = (clones(root).unreferencedCandidates ?? []).map((id) => units[id]?.name);
    expect(listed).toEqual(["other"]);
  });
});
