/**
 * The C and C++ reader of `repo-tools map` (design section 14.7): the includes of a file and the
 * names that it defines at file or namespace scope.
 */
import { describe, expect, test } from "bun:test";
import { type CppModule, maskCpp, parseCpp } from "../../src/map/cpp.ts";

const header = (text: string): CppModule => parseCpp(text, true);
const source = (text: string): CppModule => parseCpp(text, false);
const names = (text: string): string[] => header(text).exports;
const kinds = (text: string): Record<string, string> => header(text).exportKinds;

describe("the includes", () => {
  const specs = (text: string): string[] => header(text).includes.map((i) => i.text);

  test("both forms, with any spacing, a digraph-free `#`, and a trailing comment", () => {
    expect(
      specs('#include "a.h"\n  #  include <b/c.h> // why\n#include"d.h"\n#include<e>\n'),
    ).toEqual(['"a.h"', "<b/c.h>", '"d.h"', "<e>"]);
  });

  test("an include in a comment or in a string is no include", () => {
    const text = [
      '// #include "a.h"',
      "/*",
      '#include "b.h"',
      "*/",
      'const char* s = "\\',
      '#include \\"c.h\\"";',
      'const char* r = R"x(',
      '#include "d.h"',
      ')x";',
      '/* one */ #include "e.h"',
      '#include "f/*g*/h.h"',
      "// a comment that continues \\",
      '#include "i.h"',
    ].join("\n");
    expect(specs(text)).toEqual(['"e.h"', '"f/*g*/h.h"']);
  });

  test("an include counts in each branch of a condition", () => {
    expect(
      specs('#if A\n#include "a.h"\n#elif B\n#include "b.h"\n#else\n#include "c.h"\n#endif\n'),
    ).toEqual(['"a.h"', '"b.h"', '"c.h"']);
  });

  test("an include of a macro has its own form, and a backslash is a path separator", () => {
    const mod = header("#include CONFIG_H\n#include FT(x)\n#include <sys\\types.h>\n");
    expect(mod.includes).toEqual([
      { text: "CONFIG_H", form: "macro", path: "" },
      { text: "FT(x)", form: "macro", path: "" },
      { text: "<sys\\types.h>", form: "angle", path: "sys/types.h" },
    ]);
  });

  test("an apostrophe in a number or in an #error line does not hide the next include", () => {
    expect(
      specs(
        `#error don't build this\nint n = 1'000'000;\n#include "a.h"\nchar q = '"';\n#include "b.h"\n`,
      ),
    ).toEqual(['"a.h"', '"b.h"']);
  });
});

describe("maskCpp", () => {
  test("comments become spaces, literals keep their quotes, and the lines stay", () => {
    expect(maskCpp('a /* x\ny */ b "c//d" // e\nf')).toBe('a  \n b "" \nf');
  });
});

describe("the exports: types", () => {
  test("a type is an export when it has a body", () => {
    expect(
      kinds(
        "class A {};\nstruct B { int x; };\nunion C { int i; float f; };\nenum D { d1 };\n" +
          "enum class E : unsigned char { e1 };\nenum struct F { f1 };\nclass G;\nstruct H;\nenum I : int;\n",
      ),
    ).toEqual({ A: "class", B: "class", C: "class", D: "enum", E: "enum", F: "enum" });
  });

  test("an export macro or an attribute between the keyword and the name is no name", () => {
    expect(
      names(
        "class FOO_API Bar : public Base<int> { void f(); };\n" +
          "struct FOO_API(2) Baz final {};\nclass Qux final : Bar {};\n" +
          "struct alignas(16) V4 { float f[4]; };\nclass [[nodiscard]] R {};\n" +
          'struct __attribute__((visibility("default"))) S {};\nclass __declspec(dllexport) T {};\n' +
          "enum class FOO_API Mode { on };\ntemplate <typename U, class W = X<int>> class FOO_API Tpl {};\n",
      ),
    ).toEqual(["Bar", "Baz", "Qux", "V4", "R", "S", "T", "Mode", "Tpl"]);
  });

  test("a member type, a specialisation and a type defined through its scope are no exports", () => {
    expect(
      names(
        "class A { class Inner {}; enum E { x }; void f(); static int g(); };\n" +
          "template <> struct hash<A> { int operator()(int) const; };\n" +
          "template <class T> struct hash<Box<T>> {};\nstruct A::Late { int x; };\n",
      ),
    ).toEqual(["A"]);
  });

  test("aliases: typedef and using, with a function pointer, an array and several names", () => {
    expect(
      kinds(
        "typedef unsigned int uint;\ntypedef struct { int x; } P, *PPtr;\ntypedef struct node { int y; } node_t;\n" +
          "typedef void (*callback)(int, char);\ntypedef float mat4[4][4];\ntypedef void*(alloc_f)(size_t n);\n" +
          "typedef int fn_t(int);\ntypedef std::function<int(float, int)> pos_f;\ntypedef std::map<int, int> M, N;\n" +
          "using Vec = std::vector<int>;\ntemplate <class T> using Ptr = std::shared_ptr<T>;\n" +
          "using namespace std;\nusing std::string;\nnamespace fs = std::filesystem;\n",
      ),
    ).toEqual({
      uint: "type",
      P: "type",
      PPtr: "type",
      node: "class",
      node_t: "type",
      callback: "type",
      mat4: "type",
      alloc_f: "type",
      fn_t: "type",
      pos_f: "type",
      M: "type",
      N: "type",
      Vec: "type",
      Ptr: "type",
    });
  });
});

describe("the exports: functions and constants", () => {
  test("a definition and a declaration are exports, and only the definition defines the name", () => {
    const mod = header("int f(int a);\ninline int g() { return 1; }\nextern int h(void);\n");
    expect(mod.exports).toEqual(["f", "g", "h"]);
    expect(mod.exportKinds).toEqual({ f: "function", g: "function", h: "function" });
    expect(mod.definitions).toEqual(["g"]);
  });

  test("the return type can be a template, a reference, an elaborated type or a macro", () => {
    expect(
      names(
        "std::function<void(int)> make(std::map<int, int> m = {});\nconst Foo& ref();\n" +
          "struct point origin(void) { struct point p = {0}; return p; }\nauto trail(int x) -> decltype(x);\n" +
          "CJSON_PUBLIC(char *) print_it(const int *item);\nFOO_API int api(int);\nunsigned long long big();\n" +
          "template <class T, int N = (3 > 2)> T tmpl(T (&a)[N]) { return a[0]; }\n" +
          "__attribute__((noreturn)) void die(const char*) noexcept(true);\n",
      ),
    ).toEqual(["make", "ref", "origin", "trail", "print_it", "api", "big", "tmpl", "die"]);
  });

  test("a static function and an anonymous namespace are private; a named namespace is not", () => {
    const mod = header(
      "static int hidden(int x) { return x; }\nnamespace { class Q {}; int q() { return 0; } }\n" +
        "namespace a::b { class C {}; inline namespace v1 { void f(); } namespace { class P {}; } }\n",
    );
    expect(mod.exports).toEqual(["C", "f"]);
    expect(mod.definitions).toEqual(["a::b::C"]);
  });

  test("an out-of-line member is no export", () => {
    expect(
      names(
        "inline void Foo::bar() {}\nFoo::Foo() : a(1), b{2} { init(); }\nFoo::~Foo() {}\n" +
          "template <class T> int Box<T>::get() const { return 1; }\nint Foo::count = 0;\n" +
          "std::ostream& operator<<(std::ostream& o, const Foo& f) { return o; }\n" +
          "bool operator==(const Foo& a, const Foo& b);\nFoo::operator bool() const { return true; }\nvoid after();\n",
      ),
    ).toEqual(["after"]);
  });

  test("a constant is an export of a header; a variable is none", () => {
    expect(
      kinds(
        "constexpr double PI = 3.14;\nstatic const int N = 4;\ninline constexpr Vec Z{0, 0};\n" +
          'const Vec ZERO(0, 0);\nFoo made(3);\nconst char* const NAMES[] = {"a", "b"};\nint counter = 0;\nextern int shared;\n' +
          "template <class T> constexpr bool is_ok = false;\ntemplate <class T> concept Num = requires(T t) { t + t; };\n",
      ),
    ).toEqual({
      PI: "const",
      N: "const",
      Z: "const",
      ZERO: "const",
      NAMES: "const",
      is_ok: "const",
      Num: "type",
    });
  });

  test("a source file gives only the names that another file can use", () => {
    const mod = source(
      "const int N = 4;\nconstexpr int M = 5;\nint other(int);\nextern int x;\n" +
        "const Vec ZERO(a, b);\nclass Local {};\nint f() { return N; }\n",
    );
    expect(mod.exports).toEqual(["Local", "f"]);
  });

  test("a macro is no export: a definition, a call, and a test body", () => {
    expect(
      names(
        "#define MAX(a, b) ((a) > (b) ? (a) : \\\n   (b))\n#define LIMIT 4\nREGISTER_CLASS(Foo)\n" +
          "REGISTER_TYPE(Foo);\nclass FOO_API Foo {};\nTEST(Suite, Name) { int x; }\nBEGIN_NS\nclass Bar {};\nEND_NS\n" +
          'static_assert(sizeof(int) == 4, "x");\nENUM_BEGIN(Mode)\nvoid last(int);\n',
      ),
    ).toEqual(["Foo", "Bar", "last"]);
  });

  test("main is no export", () => {
    expect(
      source("int main(int argc, char** argv) { return 0; }\nint helper() { return 1; }\n").exports,
    ).toEqual(["helper"]);
  });
});

describe("the conditions of the preprocessor", () => {
  test('an extern "C" guard is transparent', () => {
    expect(
      names(
        '#ifdef __cplusplus\nextern "C" {\n#endif\nint f(void);\n#ifdef __cplusplus\n}\n#endif\n' +
          'extern "C" int g(void);\nextern "C" { struct S { int x; }; }\nvoid h();\n',
      ),
    ).toEqual(["f", "g", "S", "h"]);
  });

  test("two heads of one body do not hide the names after it", () => {
    expect(
      names(
        "#if A\nclass X : public Y {\n#else\nclass X {\n#endif\n  void f();\n};\nvoid after();\n",
      ),
    ).toEqual(["X", "after"]);
  });

  test("each balanced branch gives its names", () => {
    expect(names("#ifdef W\nvoid w();\n#else\nvoid p() {}\n#endif\n")).toEqual(["w", "p"]);
  });
});

describe("a line continuation in an include", () => {
  test("a backslash and a line end join the lines, in any place of the directive", () => {
    const text = '#include \\\n  "a.h"\n#include <b\\\n.h>\n#inc\\\nlude "c.h"\n#include "d.h"\n';
    expect(header(text).includes.map((i) => i.text)).toEqual(['"a.h"', "<b.h>", '"c.h"', '"d.h"']);
  });

  test("the lines of the source keep their count, so the scanner reads the code after it", () => {
    expect(names('#include \\\n"a.h"\nvoid after(void);\n')).toEqual(["after"]);
  });
});

describe("a condition with a literal value", () => {
  const specs = (text: string): string[] => header(text).includes.map((i) => i.text);

  test("only a literal false drops an include, and the else of a literal true", () => {
    const text = [
      "#if 0",
      '#include "dead1.h"',
      "#else",
      '#include "else.h"',
      "#endif",
      "#if false",
      '#include "dead2.h"',
      "#elif X",
      '#include "elif.h"',
      "#endif",
      "#if 1",
      '#include "live.h"',
      "#else",
      '#include "dead3.h"',
      "#endif",
      "#if true",
      "#elif Y",
      '#include "dead4.h"',
      "#else",
      '#include "dead5.h"',
      "#endif",
      "#if 0 // legacy code",
      "#ifdef A",
      '#include "dead6.h"',
      "#endif",
      "#endif",
      "#ifdef Z",
      '#include "z.h"',
      "#endif",
      "#if defined(X) && 0",
      '#include "unknown.h"',
      "#endif",
    ].join("\n");
    expect(specs(text)).toEqual(['"else.h"', '"elif.h"', '"live.h"', '"z.h"', '"unknown.h"']);
  });

  test("the names follow the same rule", () => {
    const text = [
      "#if 1",
      "void live(void);",
      "#else",
      "void dead1(void);",
      "#endif",
      "#if false",
      "void dead2(void);",
      "#elif X",
      "void elif(void);",
      "#endif",
      "#if 0",
      "void dead3(void);",
      "#else",
      "void other(void);",
      "#endif",
    ].join("\n");
    expect(names(text)).toEqual(["live", "elif", "other"]);
  });
});

describe("the time of the scanner grows with the size of the file", () => {
  /**
   * The best time of `parseCpp` at 4000 repeats, divided by the best time at 1000 repeats. The two
   * sizes run in turns, so a slow moment of the machine reaches both. The first run warms up.
   */
  function growth(make: (n: number) => string): number {
    const time = (text: string): number => {
      const start = performance.now();
      parseCpp(text, true);
      return performance.now() - start;
    };
    const small = make(1000);
    const large = make(4000);
    time(small);
    let leastSmall = Number.POSITIVE_INFINITY;
    let leastLarge = Number.POSITIVE_INFINITY;
    for (let run = 0; run < 15; run++) {
      leastSmall = Math.min(leastSmall, time(small));
      leastLarge = Math.min(leastLarge, time(large));
    }
    return leastLarge / Math.max(leastSmall, 1);
  }

  /** Four times the input may need about four times the time. A square law gives sixteen. */
  const LIMIT = 10;

  test("nested conditions, each with a line", () => {
    const make = (n: number): string =>
      Array.from({ length: n }, (_, i) => `#if A${i}\nvoid f${i}(void);\n`).join("") +
      "#endif\n".repeat(n);
    expect(growth(make)).toBeLessThan(LIMIT);
  });

  test("macro calls without a semicolon before one declaration", () => {
    const make = (n: number): string => `${"ENTRY(a, b)\n".repeat(n)}void f(void);\n`;
    expect(growth(make)).toBeLessThan(LIMIT);
  });
});
