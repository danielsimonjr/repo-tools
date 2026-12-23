/**
 * The C and C++ reader of `repo-tools clones` (design sections 17.3, 17.4 and 17.12): which
 * definitions are units, what each unit field holds, what the normal form erases and keeps, the
 * rewrite that hides macros from the parser, and which code is test code.
 */
import { afterAll, describe, expect, test } from "bun:test";
import type { Tree } from "web-tree-sitter";
import {
  CPP_LANGUAGE,
  cppDeclarations,
  cppUnitsOf,
  isTestPath,
  normaliseCpp,
} from "../../src/clones/cpp.ts";
import { codeView, prepareCpp } from "../../src/clones/cpp-text.ts";
import { LANGUAGES, languageOfPath } from "../../src/clones/languages.ts";
import type { Unit } from "../../src/clones/units.ts";
import { loadGrammar, parserFor } from "../../src/map/grammars.ts";

const trees: Tree[] = [];

// The tests parse while bun collects them, so the grammars load first.
await loadGrammar("cpp");
await loadGrammar("c");

afterAll(() => {
  for (const tree of trees) tree.delete();
});

/** Parses `source` with the grammar `grammar` and keeps the tree until the end of the run. */
function parse(source: string, grammar: "cpp" | "c" = "cpp"): Tree {
  const tree = parserFor(grammar).parse(source);
  if (!tree) throw new Error("the parser returned no tree");
  trees.push(tree);
  return tree;
}

/** The units of `source`, read as the command reads a file: after the rewrite. */
function units(source: string, minNodes = 1, file = "a.cpp", macros: string[] = []): Unit[] {
  const text = prepareCpp(source, macros);
  return cppUnitsOf(parse(text).rootNode, source, file, minNodes, { macros });
}

/** The single unit named `name`. */
function unit(all: Unit[], name: string): Unit {
  const found = all.filter((u) => u.name === name);
  if (found.length !== 1 || !found[0]) throw new Error(`expected one unit named ${name}`);
  return found[0];
}

/** The labels of the first function of `source` (the signature labels and the body labels). */
function labelsOf(source: string): string[] {
  const all = units(source);
  if (!all[0]) throw new Error("no unit in the sample");
  return all[0].labels;
}

/** The labels of a body only, for a sample that holds statements. */
function bodyLabels(statements: string): string[] {
  const root = parse(`void f() {\n${statements}\n}`).rootNode;
  const body = root.descendantsOfType("compound_statement")[0];
  if (!body) throw new Error("no body in the sample");
  return normaliseCpp(body).labels;
}

describe("the language table", () => {
  test("one language, cpp, covers the suffixes of C and C++", () => {
    for (const path of [
      "a.c",
      "a.h",
      "a.cc",
      "a.cpp",
      "a.cxx",
      "a.hpp",
      "a.hh",
      "a.hxx",
      "a.cu",
      "a.cuh",
      "a.inl",
    ]) {
      expect(languageOfPath(`src/${path}`)?.name).toBe(CPP_LANGUAGE);
    }
    expect(languageOfPath("src/a.rs")?.name).toBe("rust");
    expect(languageOfPath("src/a.ts")?.name).toBe("typescript");
    expect(languageOfPath("src/a.txt")).toBeUndefined();
    expect(Object.keys(LANGUAGES).sort()).toEqual(["cpp", "rust", "typescript"]);
  });

  test("a .c file uses the C grammar and every other suffix the C++ grammar", () => {
    const cpp = LANGUAGES.cpp;
    expect(cpp?.grammar("src/a.c")).toBe("c");
    expect(cpp?.grammar("src/a.h")).toBe("cpp");
    expect(cpp?.grammar("src/a.cu")).toBe("cpp");
  });
});

describe("cpp units: which definitions are units", () => {
  const SOURCE = `
namespace ns {
namespace { int hidden() { return 1; } }
class Foo : public Bar {
public:
  Foo(int a) : x_(a), y_{2} { init(); }
  ~Foo() override { done(); }
  bool operator==(const Foo& o) const { return x_ == o.x_; }
  virtual int get() const noexcept { return x_; }
  Foo(const Foo&) = default;
  void del() = delete;
  int decl(int);
  auto lam = [](int a) { return a + 1; };
};
template <typename T> T Foo::tpl(T a) { return a; }
template <> int Foo::tpl<int>(int a) { return a; }
void Foo::out(int a) const { go(a); }
Foo::Foo() : x_(0) {}
Foo::~Foo() {}
template <class T> auto add(T a, T b) -> decltype(a + b) { return a + b; }
int add(int a, int b, int c) { return a + b + c; }
}
extern "C" { int cfun(int a) { return a; } }
int main() { auto f = [&](int z) { return z * 2; }; return f(1); }
Foo::operator bool() const { return true; }
`;

  test("free, member, out-of-line, constructor, destructor, operator, template and extern C", () => {
    const all = units(SOURCE);
    expect(all.map((u) => `${u.container}|${u.name}|${u.kind}`)).toEqual([
      "ns|hidden|function",
      "ns::Foo|Foo|ctor",
      "ns::Foo|~Foo|dtor",
      "ns::Foo|operator==|method",
      "ns::Foo|get|method",
      "ns::Foo|lam|closure",
      "ns::Foo|tpl|method",
      "ns::Foo|tpl|method",
      "ns::Foo|out|method",
      "ns::Foo|Foo|ctor",
      "ns::Foo|~Foo|dtor",
      "ns|add|function",
      "ns|add|function",
      "|cfun|function",
      "|main|function",
      "|f|closure",
      "Foo|operator bool|method",
    ]);
  });

  test("a declaration with no body, = default and = delete are no units; two overloads are two units", () => {
    const all = units(SOURCE);
    expect(all.map((u) => u.name)).not.toContain("decl");
    expect(all.map((u) => u.name)).not.toContain("del");
    expect(all.filter((u) => u.name === "Foo" && u.kind === "ctor")).toHaveLength(2);
    expect(
      all
        .filter((u) => u.name === "add")
        .map((u) => u.params)
        .sort(),
    ).toEqual([2, 3]);
  });

  test("a lambda that no name holds is no unit, and a unit below minNodes is dropped", () => {
    expect(units("void run() { call([](int a) { return a; }); }", 1).map((u) => u.name)).toEqual([
      "run",
    ]);
    expect(units(SOURCE, 400)).toEqual([]);
  });

  test("a nested unit is a separate unit with its range inside the outer range", () => {
    const all = units(SOURCE);
    const main = unit(all, "main");
    const lambda = unit(all, "f");
    expect(lambda.startIndex).toBeGreaterThanOrEqual(main.startIndex);
    expect(lambda.endIndex).toBeLessThanOrEqual(main.endIndex);
  });

  test("a lambda inside an out-of-line method takes the class of the method as its container", () => {
    const all = units("void Foo::run() { auto helper = [](int a) { return a + 1; }; helper(2); }");
    expect(unit(all, "helper").container).toBe("Foo");
  });

  test("the C grammar reads a .c file", () => {
    const source =
      "static int sum(int *p, int n) { int t = 0; for (int i = 0; i < n; i++) t += p[i]; return t; }";
    const found = cppUnitsOf(parse(source, "c").rootNode, source, "a.c", 1);
    expect(found.map((u) => `${u.name}|${u.kind}|${u.exported}|${u.params}`)).toEqual([
      "sum|function|false|2",
    ]);
  });
});

describe("cpp units: the fields", () => {
  test("exported: external linkage and public access; never a constructor, an operator, main or a virtual", () => {
    const all = units(`
int shown(int a) { return a + 1; }
static int internal(int a) { return a + 1; }
namespace { int anon(int a) { return a + 1; } }
struct S {
  int open(int a) { return a; }
  virtual int vcall(int a) { return a; }
  int over(int a) override { return a; }
  S() { init(); }
  bool operator<(const S& o) const { return true; }
 private:
  int closed(int a) { return a; }
};
class C {
  int by_default(int a) { return a; }
 public:
  int api(int a) { return a; }
};
int S::outside(int a) { return a; }
int main() { return 0; }
`);
    const exported = all.filter((u) => u.exported).map((u) => u.name);
    expect(exported).toEqual(["shown", "open", "api"]);
  });

  test("a function inside a function body is local and not exported", () => {
    const all = units("void outer() { struct L { int m(int a) { return a; } }; }");
    expect(unit(all, "m")).toMatchObject({ kind: "local", exported: false });
  });

  test("params, lines and the doc comment", () => {
    const all = units(`
/// The sum of two numbers.
/// @param a the first
int add(int a,
        int b) {
  return a + b;
}
int none(void) { return 1; }
`);
    expect(unit(all, "add")).toMatchObject({
      params: 2,
      startLine: 4,
      endLine: 7,
      doc: "The sum of two numbers.",
      async: false,
      test: false,
      language: "cpp",
    });
    expect(unit(all, "none").params).toBe(0);
  });

  test("a template header and a one-line extern C start the unit", () => {
    const all = units(
      'template <class T>\nT twice(T a) { return a + a; }\nextern "C" int plain(int a) { return a; }\n',
    );
    expect(unit(all, "twice").startLine).toBe(1);
    expect(unit(all, "plain")).toMatchObject({ startLine: 3, kind: "function" });
  });

  test("a function with an error node has parseError, and a clean one has not", () => {
    const all = units("int ok(int a) { return a; }\nint bad(int a) { return a + ; }\n");
    expect(unit(all, "ok").parseError).toBe(false);
    expect(unit(all, "bad").parseError).toBe(true);
  });
});

describe("cpp normal form: what two alike functions keep apart", () => {
  const same = (a: string, b: string): void => expect(bodyLabels(a)).toEqual(bodyLabels(b));
  const differ = (a: string, b: string): void => expect(bodyLabels(a)).not.toEqual(bodyLabels(b));

  test("names, literals, types, comments and white space give the same labels", () => {
    same(
      "int total = 0; for (int i = 0; i < 10; i++) { total += i; } return;",
      "double  sum   = 7.5;\n// c\nfor (long j = 1; j < 99; j++) { sum += j; } return;",
    );
    same("std::vector<int> v; v.push_back(1);", "std::map<int, std::string> m; m.push_back(2);");
    same("auto r = f<int>(x);", "auto r = f<std::string>(x);");
    same("int a = (b + c) * d;", "int a = b + c * d;".replace("b + c * d", "(b + c) * d"));
  });

  test("a different operator is different", () => {
    differ("int a = b + c;", "int a = b - c;");
    differ("if (a && b) {}", "if (a || b) {}");
    differ("a++;", "a--;");
    differ("a += 1;", "a -= 1;");
    differ("bool x = !a;", "int x = -a;");
    // The member access of a value and of a pointer differ.
    differ("int a = p.x;", "int a = p->x;");
    differ("int a = *p;", "int a = &p;");
  });

  test("const, static and the volatile of a local keep their word", () => {
    differ("const int x = 1;", "int x = 1;");
    differ("static int x = 1;", "int x = 1;");
    differ("const int x = 1;", "volatile int x = 1;");
  });

  test("a reference, a pointer and a value are three shapes", () => {
    differ("auto& r = v;", "auto r = v;");
    differ("auto* r = v;", "auto r = v;");
    differ("auto& r = v;", "auto&& r = v;");
    differ("const auto& r = v;", "auto& r = v;");
  });

  test("a cast keeps its kind and loses its type", () => {
    differ("int a = static_cast<int>(b);", "int a = reinterpret_cast<int>(b);");
    differ("T* a = dynamic_cast<T*>(b);", "T* a = const_cast<T*>(b);");
    same("int a = static_cast<int>(b);", "double a = static_cast<double>(b);");
    differ("int a = static_cast<int>(b);", "int a = foo<int>(b);");
    differ("int a = (int)b;", "int a = (int*)b;");
  });

  test("a macro call with capital letters keeps its name, and a function call does not", () => {
    differ("LOG_ERROR(a);", "LOG_INFO(a);");
    same("log_error(a);", "log_info(a);");
    same("T x = T(a);", "U x = U(a);");
  });

  test("an unnamed or named scope changes nothing but a qualified name keeps its shape", () => {
    same("std::move(a);", "boost::forward(b);");
    differ("std::move(a);", "move(a);");
  });

  test("a string with any text is one literal, and a user literal too", () => {
    same('puts("hello");', 'puts("a much longer string with %d format");');
    same("a = 'x';", "a = 'y';");
  });
});

describe("cpp normal form: two tokens of one kind that mean different things", () => {
  test("delete and delete[] give different labels, as new and new[] do", () => {
    expect(bodyLabels("delete p;")).not.toEqual(bodyLabels("delete[] p;"));
    expect(bodyLabels("p = new int(1);")).not.toEqual(bodyLabels("p = new int[1];"));
  });

  test("a capture by value and a capture by reference give different labels", () => {
    expect(bodyLabels("auto g = [=](int x) { return x + a; };")).not.toEqual(
      bodyLabels("auto g = [&](int x) { return x + a; };"),
    );
  });

  test("the operator of a binary expression stays in the label", () => {
    expect(bodyLabels("return a < b;")).not.toEqual(bodyLabels("return a > b;"));
    expect(bodyLabels("return a < b;")).toEqual(bodyLabels("return c < d;"));
  });

  test("a literal and a name give no text: two bodies with other strings read alike", () => {
    expect(bodyLabels('return k ? "alpha" : "beta";')).toEqual(bodyLabels('return k ? "x" : "y";'));
  });
});

describe("cpp normal form: the signature", () => {
  test("the result and the parameters keep how they pass, not the type names", () => {
    const body = "{ int t = 0; for (int i = 0; i < 9; i++) { t += i; } return t; }";
    const value = labelsOf(`int f(int a) ${body}`);
    expect(labelsOf(`double g(double b) ${body}`)).toEqual(value);
    expect(labelsOf(`int f(const int& a) ${body}`)).not.toEqual(value);
    expect(labelsOf(`int f(int* a) ${body}`)).not.toEqual(value);
    expect(labelsOf(`int& f(int a) ${body}`)).not.toEqual(value);
    expect(labelsOf(`const int f(int a) ${body}`)).not.toEqual(value);
    expect(labelsOf(`int f(int a, int b) ${body}`)).not.toEqual(value);
  });

  test("a member function keeps its const and its reference qualifier", () => {
    const body = "{ return v_[i]; }";
    const plain = labelsOf(`struct S { int& at(int i) ${body} };`);
    expect(labelsOf(`struct S { int& at(int i) const ${body} };`)).not.toEqual(plain);
    expect(labelsOf(`struct S { int& at(int i) & ${body} };`)).not.toEqual(plain);
    expect(labelsOf(`struct S { int& at(int i) && ${body} };`)).not.toEqual(
      labelsOf(`struct S { int& at(int i) & ${body} };`),
    );
  });

  test("noexcept, virtual, override and static are not in the labels", () => {
    const body = "{ return a; }";
    const plain = labelsOf(`struct S { int f(int a) ${body} };`);
    expect(labelsOf(`struct S { virtual int f(int a) noexcept ${body} };`)).toEqual(plain);
    expect(labelsOf(`struct S { static int f(int a) ${body} };`)).toEqual(plain);
  });

  test("a constructor keeps its initializer list in the labels", () => {
    const plain = labelsOf("struct S { S(int a) { x = a; } };");
    const listed = labelsOf("struct S { S(int a) : x(a), y(0) { x = a; } };");
    expect(listed.length).toBeGreaterThan(plain.length);
    expect(listed).toContain("field_initializer");
  });
});

describe("cpp text: the rewrite that hides macros from the parser", () => {
  /** True when the rewritten text parses with no error node. */
  const clean = (source: string, macros: string[] = []): boolean =>
    !parse(prepareCpp(source, macros)).rootNode.hasError;

  test("the rewrite keeps the length and every line break", () => {
    const source =
      "class API Foo : Bar {\n  void f() {}\n};\nMACRO_STMT(x)\nint g() { return 1; }\n";
    const out = prepareCpp(source, []);
    expect(out.length).toBe(source.length);
    expect(out.split("\n").length).toBe(source.split("\n").length);
  });

  test("an export macro between class and the name", () => {
    const source =
      "class ChApi Foo : public Bar {\n public:\n  int get() const { return 1; }\n};\n";
    expect(parse(source).rootNode.hasError).toBe(true);
    expect(clean(source)).toBe(true);
    expect(units(source).map((u) => `${u.container}|${u.name}`)).toEqual(["Foo|get"]);
    expect(clean("struct EXPORT Pt {\n int x;\n};\n")).toBe(true);
    // A macro after the name (`final` by macro) leaves the name alone.
    const trailing =
      "struct Widget FINAL_CLASS : public Base {\n int get() const { return 1; }\n};\n";
    expect(clean(trailing)).toBe(true);
    expect(units(trailing).map((u) => `${u.container}|${u.name}`)).toEqual(["Widget|get"]);
  });

  test("a macro in front of a type word or a type name", () => {
    const source =
      "SIMD_INLINE int getUid() const { return m_uid; }\nChApi AngleSet Convert(int a) { return a; }\n";
    expect(parse(source).rootNode.hasError).toBe(true);
    expect(clean(source)).toBe(true);
    expect(units(source).map((u) => u.name)).toEqual(["getUid", "Convert"]);
  });

  test("a macro in front of virtual and static", () => {
    expect(clean("class A {\n  EXPORT virtual ~A();\n  DECL static int make();\n};\n")).toBe(true);
  });

  test("a macro call with no semicolon, in a namespace and in a class", () => {
    const source =
      "CH_FACTORY_REGISTER(Foo)\n\nnamespace n {\nCH_CLASS_VERSION(Foo, 3)\nint f() { return 1; }\n}\nclass B {\n  DECLARE_X(B)\n  int g() { return 1; }\n};\n";
    expect(parse(source).rootNode.hasError).toBe(true);
    expect(clean(source)).toBe(true);
    expect(units(source).map((u) => u.name)).toEqual(["f", "g"]);
  });

  test("macro statements in a row, a macro before a closing brace or an access word, a trailing macro", () => {
    const rows =
      "namespace n {\nENUM_BEGIN(A, B)\nENUM_VAL(ONE)\nENUM_VAL(TWO)\nENUM_END(A)\nint f() { return 1; }\n}\n";
    expect(parse(rows).rootNode.hasError).toBe(true);
    expect(clean(rows)).toBe(true);
    const tail =
      "class A {\n  int a;\n  ALIGNED_NEW\npublic:\n  virtual void f(int x) OVERRIDE;\n  void g(int y) OVERRIDE { call(y); }\n  ALIGNED_NEW\n};\n";
    expect(parse(tail).rootNode.hasError).toBe(true);
    expect(clean(tail)).toBe(true);
    expect(units(tail).map((u) => u.name)).toEqual(["g"]);
  });

  test("a macro after an access word, after const, and before a constructor", () => {
    const source = [
      "class A {",
      "  int a;",
      " public:",
      "  ALIGNED_NEW",
      "  ALLOCATOR();",
      "  virtual int h() const OVERRIDE { return 1; }",
      "};",
      "API Cls::Cls(int a) : x(a) { init(); }",
      "",
    ].join("\n");
    expect(parse(source).rootNode.hasError).toBe(true);
    expect(clean(source)).toBe(true);
    expect(units(source).map((u) => `${u.container}|${u.name}|${u.kind}`)).toEqual([
      "A|h|method",
      "Cls|Cls|ctor",
    ]);
    // The constructor of a class with a capital name is a constructor and not a macro.
    const shouted = "class ABC {\n ABC();\n};\n";
    expect(prepareCpp(shouted, [])).toBe(shouted);
  });

  test("a brace list as a default argument is no error", () => {
    const source =
      'void f(const std::vector<int>& v = {}, int n = 3, S s = {1, 2});\nint g(const V& v = {"a", "b"}) { return 1; }\n';
    expect(parse(source).rootNode.hasError).toBe(true);
    expect(clean(source)).toBe(true);
    expect(units(source).map((u) => u.name)).toEqual(["g"]);
  });

  test("a macro before const, before a type with template arguments and before an operator", () => {
    const source = [
      "SIMD_INLINE const Vec& get() const { return v; }",
      "CH_API Vec<3> Make(int a);",
      "CH_API Vec operator*(const Vec& a, double b);",
      "CH_API Vec operator+(const Vec& a, double b) { return a; }",
      "",
    ].join("\n");
    expect(parse(source).rootNode.hasError).toBe(true);
    expect(clean(source)).toBe(true);
    expect(units(source).map((u) => u.name)).toEqual(["get", "operator+"]);
  });

  test("valid code with two names and a keyword is left alone", () => {
    const source = "static const Foo bar(1);\nconst Foo baz(2);\nextern const Bar qux(3);\n";
    expect(prepareCpp(source, [])).toBe(source);
  });

  test("a #if group with two unbalanced branches keeps its first branch", () => {
    const source = [
      "#ifdef FAST",
      "int run(int a) {",
      "  if (a > 1) {",
      "#else",
      "int run(int a) {",
      "  if (a > 2) {",
      "#endif",
      "    return a;",
      "  }",
      "  return 0;",
      "}",
      "",
    ].join("\n");
    expect(parse(source).rootNode.hasError).toBe(true);
    expect(clean(source)).toBe(true);
    expect(prepareCpp(source, []).length).toBe(source.length);
    expect(units(source).map((u) => u.name)).toEqual(["run"]);
  });

  test("a #if group whose branches balance, and a group inside a branch, are left whole", () => {
    const balanced = "#if A\nint f() { return 1; }\n#else\nint f() { return 2; }\n#endif\n";
    expect(prepareCpp(balanced, [])).toBe(balanced);
    const nested = [
      "#if A",
      "int g(int x) {",
      "#if B",
      "  if (x) {",
      "#else",
      "  if (!x) {",
      "#endif",
      "    return 1;",
      "  }",
      "#else",
      "int g(int x) {",
      "#endif",
      "  return 0;",
      "}",
      "",
    ].join("\n");
    expect(clean(nested)).toBe(true);
    expect(units(nested).map((u) => u.name)).toEqual(["g"]);
  });

  test("a call in a function body and a function header stay as they are", () => {
    const body = "void f() {\n  LOG_X(1)\n  next();\n}\n";
    expect(prepareCpp(body, [])).toBe(body);
    const header = "Foo::Foo()\n    : x_(1) {}\nFOO(int a)\n{ }\nTYPE_NAME(a)\n{ }\n";
    expect(prepareCpp(header, [])).toBe(header);
  });

  test("a CUDA launch configuration and the configured macros", () => {
    const cuda = "void run() { kernel<<<grid, block>>>(a, b); }\n";
    expect(clean(cuda)).toBe(true);
    const named =
      "MY_EXPORT const Foo& get() { return foo; }\n__host__ __device__ int twice(int a) { return a + a; }\n";
    expect(clean(named, ["MY_EXPORT", "__host__", "__device__"])).toBe(true);
    expect(
      units(named, 1, "a.cu", ["MY_EXPORT", "__host__", "__device__"]).map((u) => u.name),
    ).toEqual(["get", "twice"]);
    expect(prepareCpp('DEPRECATED("x") void f() {}\n', ["DEPRECATED"])).toBe(
      "                void f() {}\n",
    );
  });

  test("the extern C guards of a header", () => {
    const source =
      '#ifdef __cplusplus\nextern "C" {\n#endif\nint f(int a) { return a; }\n#ifdef __cplusplus\n}\n#endif\n';
    expect(clean(source)).toBe(true);
  });

  test("valid code stays as it is", () => {
    const source = [
      "struct stat st;",
      "unsigned int a = 1;",
      "Foo bar(1);",
      "friend class Foo;",
      "enum class E : int { A };",
      "class Foo final : public Bar {};",
      "template <class T> struct X { T t; };",
      "const int k = 3;",
      "static_cast<int>(x);",
      "return Foo(1);",
      "",
    ].join("\n");
    expect(prepareCpp(source, [])).toBe(source);
  });

  test("a comment, a string and a preprocessor line are no code", () => {
    const source =
      '// class API Foo : Bar {\nconst char* s = "SIMD_INLINE int";\n#define X SIMD_INLINE int f() {}\n/* ChApi AngleSet f( */\nint n = 1\'000;\n';
    expect(prepareCpp(source, [])).toBe(source);
    const view = codeView(source);
    expect(view.length).toBe(source.length);
    expect(view).not.toContain("SIMD");
    expect(view).toContain("int n = 1'000;");
  });

  test("a raw string is no code", () => {
    const source = 'auto s = R"x(class A B { MACRO(1) )x";\nint f() { return 1; }\n';
    expect(prepareCpp(source, [])).toBe(source);
  });

  test("an #if 0 group with an unbalanced block keeps the branch that is live", () => {
    const source =
      "#if 0\nvoid old() {\n#else\nvoid cur() {\n#endif\n  work();\n}\nint z() { return 1; }\n";
    expect(clean(source)).toBe(true);
    expect(units(source).map((u) => u.name)).toEqual(["cur", "z"]);
    // Any other condition keeps the first branch.
    const first = source.replace("#if 0", "#if X");
    expect(units(first).map((u) => u.name)).toEqual(["old", "z"]);
  });

  test("an elaborated type in a function body is no class key with a macro", () => {
    const source =
      "int f(int n) {\n  struct sigaction action {};\n  struct timeval tv{0, 0};\n  return n;\n}\n";
    expect(prepareCpp(source, [])).toBe(source);
    expect(units(source)[0]?.parseError).toBe(false);
  });

  test("a brace list as the value of a local variable stays a brace list", () => {
    const source = "void f(int n) {\n  for (Point p = {0, 0}; p.x < n; p.x++) { use(p); }\n}\n";
    expect(prepareCpp(source, [])).toBe(source);
  });
});

describe("cpp text: the rewrite takes linear time", () => {
  /** The milliseconds that `prepareCpp` takes for `source`. */
  const timeOf = (source: string): number => {
    const started = performance.now();
    prepareCpp(source, ["__device__"]);
    return performance.now() - started;
  };

  test("a long line of template arguments with no stop character", () => {
    expect(timeOf(`x ${"A<B ".repeat(40_000)}\nint f() { return 1; }\n`)).toBeLessThan(2_000);
  });

  test("a long run of macro calls whose parenthesis never closes", () => {
    expect(timeOf(`namespace ns {\n${"REGISTER_THING(Type\n".repeat(20_000)}}\n`)).toBeLessThan(
      2_000,
    );
    expect(timeOf(`${"__device__(Type\n".repeat(20_000)}int f() { return 1; }\n`)).toBeLessThan(
      2_000,
    );
  });

  test("a long run of macro calls with no semicolon", () => {
    expect(timeOf(`namespace ns {\n${"REGISTER_THING(Type)\n".repeat(20_000)}}\n`)).toBeLessThan(
      2_000,
    );
  });

  test("a long run of unbalanced #if groups", () => {
    const group =
      "#if A\nint f() { if (a) {\n#else\nint f() { if (b) {\n#endif\n  return 1; } return 2; }\n";
    expect(timeOf(group.repeat(20_000))).toBeLessThan(4_000);
    expect(
      timeOf(`${"#if A\n".repeat(20_000)}int g() { return 1; }\n${"#endif\n".repeat(20_000)}`),
    ).toBeLessThan(2_000);
  });
});

describe("cpp reader: input that nests deep", () => {
  test("a function with a long expression is a unit and the walk keeps its stack", () => {
    const found = units(`int f(int a) { return ${"1+".repeat(50_000)}a; }\n`);
    expect(found.map((u) => u.name)).toEqual(["f"]);
    expect(found[0]?.labels.length).toBeGreaterThan(100_000);
  });

  test("a long chain of names takes linear time", () => {
    // A name asks for its parent, and the parent of a node costs the depth of the node.
    const started = performance.now();
    const found = units(`int f(int a) { return ${"a+".repeat(20_000)}a; }\n`);
    expect(found.map((u) => u.name)).toEqual(["f"]);
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  test("a long run of nested parentheses is a unit", () => {
    const found = units(`int f(int a) { return ${"(".repeat(30_000)}a${")".repeat(30_000)}; }\n`);
    expect(found.map((u) => u.name)).toEqual(["f"]);
  });

  test("20,000 nested #if groups give their declarations", () => {
    const source = `${"#if A\n".repeat(20_000)}int proto(int a);\n${"#endif\n".repeat(20_000)}`;
    const declared = cppDeclarations(parse(prepareCpp(source, [])).rootNode);
    expect(declared.map((d) => d.name)).toEqual(["proto"]);
  });
});

describe("cpp test code", () => {
  test("the census rule: tests folders and the test names of C++ files", () => {
    expect(isTestPath("tests/a.cpp")).toBe(true);
    expect(isTestPath("src/test/a.cpp")).toBe(true);
    expect(isTestPath("src/list_test.cc")).toBe(true);
    expect(isTestPath("src/test_list.c")).toBe(true);
    expect(isTestPath("src/list.cpp")).toBe(false);
  });

  test("a folder that the config lists is test code too", () => {
    expect(isTestPath("spec/a.cpp")).toBe(false);
    expect(isTestPath("spec/a.cpp", ["spec"])).toBe(true);
    expect(isTestPath("spec", ["spec"])).toBe(true);
    expect(isTestPath("specs/a.cpp", ["spec"])).toBe(false);
  });

  test("a unit of a test file has test true", () => {
    const text = "int f(int a) { return a + 1; }";
    const all = cppUnitsOf(parse(text).rootNode, text, "tests/a.cpp", 1);
    expect(all[0]?.test).toBe(true);
    const folder = cppUnitsOf(parse(text).rootNode, text, "spec/a.cpp", 1, {
      testFolders: ["spec"],
    });
    expect(folder[0]?.test).toBe(true);
  });
});

describe("cpp declarations: the sites that are no use, and the reach of a member", () => {
  test("a prototype, a member declaration and a friend declaration, and no body is read", () => {
    const text = `
int proto(int a);
namespace n { void inner(int); }
class C { public: int member(int a); friend void fr(C&); int ok(int a) { int local(int); return a; } };
extern "C" { int cproto(void); }
int defined(int a) { return a; }
int var = 3;
int (*pointer)(int);
`;
    const names = cppDeclarations(parse(text).rootNode).map((d) => d.name);
    expect(names.sort()).toEqual(["cproto", "fr", "inner", "member", "proto"]);
  });

  test("a member is open when it is public in every class, not virtual, not static at namespace level", () => {
    const text = `
int shown(int a);
static int hidden_fn(int a);
namespace { int anon(int a); }
namespace ns { int inside(int a); }
class C {
  int by_default(int a);
 public:
  int open(int a);
  virtual int vcall(int a);
  int over(int a) override;
  static int make(int a);
 private:
  int closed(int a);
};
struct S {
  int plain(int a);
  struct In { int deep(int a); };
 private:
  struct Hidden { int deeper(int a); };
};
`;
    const keys = Object.fromEntries(
      cppDeclarations(parse(text).rootNode).map((d) => [d.member?.key, d.member?.open]),
    );
    expect(keys).toEqual({
      shown: true,
      hidden_fn: false,
      anon: false,
      "ns::inside": true,
      "C::by_default": false,
      "C::open": true,
      "C::vcall": false,
      "C::over": false,
      "C::make": true,
      "C::closed": false,
      "S::plain": true,
      "S::In::deep": true,
      "S::Hidden::deeper": false,
    });
  });

  test("a preprocessor group in a class keeps the access of the section that holds it", () => {
    const text = `
class C {
 private:
#ifdef X
  int closed(int a);
#else
  int closed_too(int a);
#endif
 public:
#if Y
  int open(int a);
#endif
};
`;
    const keys = Object.fromEntries(
      cppDeclarations(parse(text).rootNode).map((d) => [d.member?.key, d.member?.open]),
    );
    expect(keys).toEqual({ "C::closed": false, "C::closed_too": false, "C::open": true });
  });
});
