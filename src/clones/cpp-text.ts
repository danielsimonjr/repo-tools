/**
 * The text rewrite of the C and C++ reader of `repo-tools clones` (design section 17.12). A macro
 * can break the grammar: an export macro between `class` and the name, a macro that stands before
 * a return type, a macro call with no semicolon, a CUDA qualifier. The rewrite blanks such a token
 * and keeps the length of the text and every line break, so the positions of the tree hold.
 *
 * The rules find the tokens in a view of the text. The view has no comment, no string or character
 * literal and no preprocessor line, so a rule never reads one of them as code.
 */
import { sanitiseGuards } from "../docs/cfamily.ts";

/** A half-open range of the text, and the character that replaces its first character (a space by default). */
type Span = readonly [start: number, end: number, first?: string];

/** The words of C and C++ that no rule reads as the name of a macro. */
const KEYWORDS: ReadonlySet<string> = new Set(
  (
    "alignas alignof and and_eq asm auto bitand bitor bool break case catch char char8_t char16_t " +
    "char32_t class compl concept const consteval constexpr constinit const_cast continue co_await " +
    "co_return co_yield decltype default delete do double dynamic_cast else enum explicit export " +
    "extern false final float for friend goto if inline int long mutable namespace new noexcept not " +
    "not_eq nullptr operator or or_eq override private protected public register reinterpret_cast " +
    "requires return short signed sizeof static static_assert static_cast struct switch template " +
    "this thread_local throw true try typedef typeid typename union unsigned using virtual void " +
    "volatile wchar_t while xor xor_eq"
  ).split(" "),
);

/** True for a character that can be part of a name. */
const isWord = (c: string | undefined): boolean => c !== undefined && /[\w$]/.test(c);

/** The end of the line that holds `from`, or the end of the text. */
function lineEnd(text: string, from: number): number {
  const end = text.indexOf("\n", from);
  return end === -1 ? text.length : end;
}

/** The end of a literal that starts at `from` with the quote `quote`. The escapes count. */
function literalEnd(text: string, from: number, quote: string): number {
  let i = from + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") i += 2;
    else if (c === quote) return i + 1;
    else if (c === "\n") return i;
    else i++;
  }
  return text.length;
}

/** The end of a raw string literal whose quote is at `quote`, or -1 when the text is no raw string. */
function rawStringEnd(text: string, quote: number): number {
  const open = text.indexOf("(", quote);
  if (open === -1 || open - quote > 17) return -1;
  const delimiter = text.slice(quote + 1, open);
  if (/[\s\\)"]/.test(delimiter)) return -1;
  const close = text.indexOf(`)${delimiter}"`, open);
  return close === -1 ? text.length : close + delimiter.length + 2;
}

/**
 * The ranges of the comments, the string and character literals and the preprocessor lines of
 * `text`, and the ranges of the preprocessor lines alone. A preprocessor line ends at a line break
 * that no backslash continues.
 */
function nonCode(text: string): { spans: Span[]; directives: Span[] } {
  const spans: Span[] = [];
  const directives: Span[] = [];
  const n = text.length;
  let lineStart = true;
  let i = 0;
  while (i < n) {
    const c = text[i] as string;
    if (c === "\n") {
      lineStart = true;
      i++;
      continue;
    }
    if (lineStart && (c === " " || c === "\t" || c === "\r")) {
      i++;
      continue;
    }
    if (lineStart && c === "#") {
      let j = i;
      while (
        j < n &&
        !(text[j] === "\n" && text[j - 1] !== "\\" && text.slice(j - 2, j) !== "\\\r")
      ) {
        j++;
      }
      spans.push([i, j]);
      directives.push([i, j]);
      i = j;
      continue;
    }
    lineStart = false;
    const next = text[i + 1];
    if (c === "/" && next === "/") {
      const end = lineEnd(text, i);
      spans.push([i, end]);
      i = end;
    } else if (c === "/" && next === "*") {
      const close = text.indexOf("*/", i + 2);
      const end = close === -1 ? n : close + 2;
      spans.push([i, end]);
      i = end;
    } else if (c === '"') {
      const raw = text[i - 1] === "R" ? rawStringEnd(text, i) : -1;
      const end = raw === -1 ? literalEnd(text, i, '"') : raw;
      spans.push([i, end]);
      i = end;
    } else if (c === "'") {
      const end = literalEnd(text, i, "'");
      spans.push([i, end]);
      i = end;
    } else if (/[0-9]/.test(c) && !isWord(text[i - 1])) {
      // A number may hold digit separators (`1'000`), which are no character literals.
      i++;
      while (i < n && /[\w.']/.test(text[i] as string)) i++;
    } else if (isWord(c)) {
      while (i < n && isWord(text[i])) i++;
    } else {
      i++;
    }
  }
  return { spans, directives };
}

/** The text of `text` between `from` and `to` with each character changed to a space. A line break stays. */
const spaces = (text: string, from: number, to: number): string =>
  text.slice(from, to).replace(/[^\r\n]/g, " ");

/** `text` with each range of `spans` changed to spaces, and the first character of a range to its `first`. */
function blank(text: string, spans: readonly Span[]): string {
  if (spans.length === 0) return text;
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  let out = "";
  let at = 0;
  for (const [start, end, first] of sorted) {
    if (start < at) continue;
    out += text.slice(at, start);
    out += first === undefined ? spaces(text, start, end) : first + spaces(text, start + 1, end);
    at = end;
  }
  return out + text.slice(at);
}

/** The text with no comment, no literal and no preprocessor line. The length holds. */
export function codeView(text: string): string {
  return blank(text, nonCode(text).spans);
}

/**
 * The table of the parentheses of `view`: at the index of each `(` it holds the index of the `)` that
 * closes it, or -1 when none does. A search from each `(` would scan to the end of the text for each
 * parenthesis that never closes.
 */
function parenMatches(view: string): Int32Array {
  const closes = new Int32Array(view.length).fill(-1);
  const open: number[] = [];
  for (let i = 0; i < view.length; i++) {
    const c = view[i];
    if (c === "(") open.push(i);
    else if (c === ")") {
      const at = open.pop();
      if (at !== undefined) closes[at] = i;
    }
  }
  return closes;
}

/** A name of capital letters, digits and underscores, of three characters or more. */
const SHOUTED = /^[A-Z][A-Z0-9_]{2,}$/;

/**
 * The first rule: `class Macro Name :` and `struct Macro Name {` give the range of `Macro`. The rule
 * leaves the function bodies alone: there `struct stat st {};` declares a variable of an elaborated
 * type, and no export macro stands in front of a local class.
 */
function classKeyMacros(view: string): Span[] {
  const spans: Span[] = [];
  const pattern =
    /\b(?:class|struct|union)(\s+)([A-Za-z_]\w*)(\s+)([A-Za-z_]\w*)(?=\s*(?::(?!:)|\{|<))/g;
  const bodies = bodyRanges(view);
  let body = 0;
  for (const m of view.matchAll(pattern)) {
    const at = m.index as number;
    while (body < bodies.length && (bodies[body] as Span)[1] <= at) body++;
    if (body < bodies.length && (bodies[body] as Span)[0] < at) continue;
    const [whole, , first = "", , second = ""] = m;
    if (KEYWORDS.has(first) || KEYWORDS.has(second)) continue;
    // A name of capital letters and underscores after a plain name is a trailing macro
    // (`struct Widget FINAL_CLASS : Base`). Otherwise the first name is the macro.
    const trailing = !SHOUTED.test(first) && SHOUTED.test(second) && second.includes("_");
    const from = whole.search(/\s/);
    const start = (m.index as number) + whole.indexOf(trailing ? second : first, from);
    const word = trailing ? second : first;
    spans.push([start, start + word.length]);
  }
  return spans;
}

/** The type words that no name can stand in front of. */
const TYPE_WORDS =
  "void|bool|char|char8_t|char16_t|char32_t|wchar_t|short|int|long|float|double|signed|unsigned|auto";

/** The specifier words that open a declaration. A macro name stands in front of them as a decoration. */
const SPECIFIER_WORDS = "virtual|explicit|friend|typedef|static|inline|extern|constexpr";

/**
 * The second rule: a name directly in front of a type word or a specifier word is a macro, because
 * no declaration puts a type name there (`SIMD_INLINE int f()`, `EXPORT virtual ~X();`).
 */
function decorationMacros(view: string): Span[] {
  const spans: Span[] = [];
  const pattern = new RegExp(
    `(?<![\\w:.>])([A-Za-z_]\\w*)\\s+(?=(?:${TYPE_WORDS}|${SPECIFIER_WORDS})\\b)`,
    "g",
  );
  for (const m of view.matchAll(pattern)) {
    const name = m[1] as string;
    if (!KEYWORDS.has(name)) spans.push([m.index as number, (m.index as number) + name.length]);
  }
  return spans;
}

/** A name. */
const NAME = String.raw`[A-Za-z_]\w*`;

/** The most characters of the template arguments of a type that the third rule reads. */
const TEMPLATE_ARGUMENTS_LIMIT = 256;

/**
 * A type: a qualified name with template arguments that hold no parenthesis. The limit keeps the search
 * for the closing `>` short: with no limit, a long line of `A<B A<B ...` costs the square of its length.
 */
const TYPE = String.raw`${NAME}(?:::${NAME})*(?:\s*<[^;(){}]{0,${TEMPLATE_ARGUMENTS_LIMIT}}>)?`;

/** The name of a function: a name, a destructor, a qualified name or an operator. */
const DECLARED = String.raw`~?${NAME}(?:::~?${NAME})*|operator\s*[-+*/%^&|~!=<>,]+`;

/**
 * The third rule: a macro in front of a type and a name that end in `(`. A declaration has a type and
 * a name only, so a third name, or a name and `const` before the type, shows a macro
 * (`CH_API AngleSet Convert(`, `SIMD_INLINE const Vec& get(`). A keyword in the row stops the rule. A name in
 * front of `Class::Class(` is a macro too, because a constructor has no result type.
 */
function leadingMacros(view: string): Span[] {
  const spans: Span[] = [];
  const pattern = new RegExp(
    String.raw`(?<![\w:.>~])(${NAME})\s+(?:const\s+)?(${TYPE})(?:\s+|\s*[*&]+\s*)(${DECLARED})\s*\(`,
    "g",
  );
  const qualifiedConstructor = new RegExp(
    String.raw`(?<![\w:.>~])(${NAME})\s+(?:${NAME}::)*(${NAME})::~?\2\s*\(`,
    "g",
  );
  for (const m of view.matchAll(qualifiedConstructor)) {
    const first = m[1] as string;
    if (!KEYWORDS.has(first)) spans.push([m.index as number, (m.index as number) + first.length]);
  }
  for (const m of view.matchAll(pattern)) {
    const [, first = "", type = "", declared = ""] = m;
    const words = [first, type.split(/[:<\s]/)[0] as string, declared.split("::")[0] as string];
    if (words.some((w) => KEYWORDS.has(w) && w !== "operator")) continue;
    spans.push([m.index as number, (m.index as number) + first.length]);
  }
  return spans;
}

/** The CUDA launch configuration `kernel<<<grid, block>>>(args)`: the range of `<<<...>>>`. */
function launchConfigurations(view: string): Span[] {
  const spans: Span[] = [];
  for (const m of view.matchAll(/<<<[^;{}]*?>>>/g)) {
    spans.push([m.index as number, (m.index as number) + m[0].length]);
  }
  return spans;
}

/**
 * The macros that the caller names: each name, and its argument list when one follows. The caller
 * gets the names from the config key `clones.macros` or the flag `--macros`.
 */
function namedMacros(view: string, names: readonly string[], closes: Int32Array): Span[] {
  const spans: Span[] = [];
  if (names.length === 0) return spans;
  const pattern = new RegExp(`(?<![\\w$])(?:${names.map(quote).join("|")})(?![\\w$])`, "g");
  for (const m of view.matchAll(pattern)) {
    const start = m.index as number;
    let end = start + m[0].length;
    const open = /^\s*\(/.exec(view.slice(end));
    if (open) {
      const close = closes[end + open[0].length - 1] as number;
      if (close !== -1) end = close + 1;
    }
    spans.push([start, end]);
  }
  return spans;
}

/** The text of `name` as a part of a regular expression. */
const quote = (name: string): string => name.replace(/[^\w]/g, "\\$&");

/** The head of a block that a macro call can stand in: a namespace, a class, a union, an enum, a linkage block. */
const SCOPE_HEAD = /(?:^|[\s)>])(?:namespace|class|struct|union|enum)\b[^()]*$|\bextern\s*$/;

/** The word that a function header continues with after a closing parenthesis. */
const HEADER_AFTER = /^(?:const|volatile|noexcept|override|final|try|throw|requires)\b/;

/** The index of the brace that closes the one at `open`, or -1. */
function closingBrace(view: string, open: number): number {
  let depth = 0;
  for (let i = open; i < view.length; i++) {
    const c = view[i];
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return -1;
}

/**
 * The ranges of the function bodies that no other body holds, from the opening brace to the closing
 * brace. A namespace, a class, a union, an enum and a linkage block are no body.
 */
function bodyRanges(view: string): Span[] {
  const ranges: Span[] = [];
  const scopes: boolean[] = [];
  let bodies = 0;
  let start = 0;
  let statement = 0;
  for (let i = 0; i < view.length; i++) {
    const c = view[i];
    if (c === "{") {
      const scope = SCOPE_HEAD.test(view.slice(statement, i));
      scopes.push(scope);
      if (!scope && bodies++ === 0) start = i;
      statement = i + 1;
    } else if (c === "}") {
      if (scopes.pop() === false && --bodies === 0) ranges.push([start, i + 1]);
      statement = i + 1;
    } else if (c === ";") {
      statement = i + 1;
    }
  }
  return ranges;
}

/** An access word of a class at a given place: it ends with a colon and starts no statement. */
const ACCESS = /(?:public|private|protected)\s*:/y;

/** A block that the walk has opened. */
interface Block {
  /** True for a namespace, a class, a union, an enum or a linkage block. */
  scope: boolean;
  /** The text of the head of the block, for example `class A : public B`. */
  head: string;
}

/**
 * The fourth rule: the macros that stand in a namespace or a class and that no declaration holds.
 * The walk tracks the blocks, so a rule applies only where no function body is open.
 *
 * - A call with a name of capital letters that stands alone on its line with no semicolon
 *   (`CH_FACTORY_REGISTER(X)`) becomes `;`, an empty declaration. A call that a `{`, a `:` or a header
 *   word follows is a function header, and the rule leaves it.
 * - A call of that kind with a semicolon (`ALIGNED_ALLOCATOR();`) is blanked, unless the name is the name of
 *   a class that holds the call: that is a constructor.
 * - A name of capital letters alone on its line, before `}`, an access word or the end of the text
 *   (`Q_OBJECT`), is blanked.
 * - A name of capital letters between `)` (or `const`) and `;` or `{` (`void f() OVERRIDE;`) is blanked.
 * - A brace list as a default argument (`const V& v = {}`) becomes `0`: the grammar cannot read it.
 */
function scopeMacros(view: string, closes: Int32Array): Span[] {
  const spans: Span[] = [];
  const call = /[ \t]*([A-Z][A-Z0-9_]{2,})[ \t]*\(/y;
  const bare = /[ \t]*([A-Z][A-Z0-9_]{2,})[ \t]*\r?\n\s*(?=\}|(?:public|private|protected)\b|$)/y;
  const trailing = /\)(?:\s+(?:const|noexcept|volatile))*\s+([A-Z][A-Z0-9_]{2,})(?=\s*[;{])/y;
  const lineRest = /[ \t\r]*(?:\n\s*|$)/y;
  const semicolon = /[ \t]*;/y;
  const defaultList = /\s*\{/y;
  const stack: Block[] = [];
  let bodies = 0;
  let parens = 0;
  let statement = 0;
  let atLineStart = true;
  /** The first place after white space and access words from `statement`, and the statement it belongs to. */
  let first = { statement: -1, at: 0 };
  /** True when only an access word stands between the start of the statement and `at`. */
  const begins = (at: number): boolean => {
    if (first.statement !== statement) {
      let from = statement;
      for (;;) {
        while (from < view.length && /\s/.test(view[from] as string)) from++;
        ACCESS.lastIndex = from;
        if (!ACCESS.test(view)) break;
        from = ACCESS.lastIndex;
      }
      first = { statement, at: from };
    }
    return at === first.at;
  };
  for (let i = 0; i < view.length; i++) {
    if (atLineStart && bodies === 0) {
      call.lastIndex = i;
      const m = call.exec(view);
      const start = m ? i + m[0].indexOf(m[1] as string) : -1;
      if (m && begins(start)) {
        const name = m[1] as string;
        const close = closes[i + m[0].length - 1] as number;
        lineRest.lastIndex = close + 1;
        const tail = close === -1 ? null : lineRest.exec(view);
        const next = view[lineRest.lastIndex] ?? "";
        const header = HEADER_AFTER.test(view.slice(lineRest.lastIndex, lineRest.lastIndex + 12));
        semicolon.lastIndex = close + 1;
        const ended = close !== -1 && semicolon.test(view);
        const holder = new RegExp(`\\b${name}\\b`);
        if (tail && !/[{:,;=\-.[)?(]/.test(next) && !header) {
          spans.push([start, close + 1, ";"]);
          statement = close + 1;
          i = close;
          atLineStart = false;
          continue;
        }
        if (ended && !stack.some((block) => block.scope && holder.test(block.head))) {
          spans.push([start, close + 1]);
          i = close;
          atLineStart = false;
          continue;
        }
      }
      bare.lastIndex = i;
      const b = bare.exec(view);
      const at = b ? i + b[0].indexOf(b[1] as string) : -1;
      if (b && begins(at)) {
        spans.push([at, at + (b[1] as string).length]);
        statement = at + (b[1] as string).length;
        i = statement - 1;
        atLineStart = false;
        continue;
      }
    }
    atLineStart = false;
    const c = view[i];
    if (c === "{") {
      const head = view.slice(statement, i);
      const scope = SCOPE_HEAD.test(head);
      stack.push({ scope, head });
      if (!scope) bodies++;
      statement = i + 1;
      parens = 0;
    } else if (c === "}") {
      if (stack.pop()?.scope === false) bodies--;
      statement = i + 1;
      parens = 0;
    } else if (c === ";") {
      statement = i + 1;
      parens = 0;
    } else if (c === "(") {
      parens++;
    } else if (c === ")") {
      parens = Math.max(0, parens - 1);
      if (bodies === 0) {
        trailing.lastIndex = i;
        const m = trailing.exec(view);
        if (m) spans.push([i + m[0].length - (m[1] as string).length, i + m[0].length]);
      }
    } else if (c === "=" && parens > 0 && bodies === 0) {
      defaultList.lastIndex = i + 1;
      const m = defaultList.exec(view);
      const close = m ? closingBrace(view, i + m[0].length) : -1;
      if (m && close !== -1) {
        const open = i + m[0].length - 1;
        spans.push([open, close + 1, "0"]);
        i = close;
      }
    } else if (c === "\n") {
      atLineStart = true;
    }
  }
  return spans;
}

/** The opening braces and parentheses minus the closing ones of a text. */
interface Balance {
  braces: number;
  parens: number;
}

/** The balance of the part of `view` from `from` to `to`. */
function balanceOf(view: string, from: number, to: number): Balance {
  const balance = { braces: 0, parens: 0 };
  for (let i = from; i < to; i++) {
    const c = view[i];
    if (c === "{") balance.braces++;
    else if (c === "}") balance.braces--;
    else if (c === "(") balance.parens++;
    else if (c === ")") balance.parens--;
  }
  return balance;
}

/** A `#if` group that the walk has opened. */
interface Group {
  branches: Balance[];
  /** The offset of the first `#else` or `#elif` line, or -1. */
  alternative: number;
  /** The end of that line, and its directive (`else`, `elif`, ...). */
  alternativeEnd: number;
  alternativeKind: string;
  /** The range of the `#if` line. */
  open: Span;
  /** True for `#if 0`: the first branch is dead code. */
  dead: boolean;
}

/**
 * The fifth rule: a `#if` group whose branches do not close what they open. Two branches that each
 * open a block (`if (a) {` and `if (b) {`) give the parser two openings and one closing. The rule keeps
 * the first branch (the second one of `#if 0` with `#else`) and blanks the others, from the `#else` line to the `#endif` line, and the `#if`
 * line too, because a group that holds half a block is a parse error. A group whose
 * branches balance is left whole. The walk goes through the groups from the inside out: a group
 * hands the balance of what it keeps to the branch that holds it.
 */
function unbalancedBranches(text: string, view: string, directives: readonly Span[]): Span[] {
  const spans: Span[] = [];
  const stack: Group[] = [];
  const outside: Balance = { braces: 0, parens: 0 };
  const add = (to: Balance, from: Balance): void => {
    to.braces += from.braces;
    to.parens += from.parens;
  };
  const current = (): Balance => stack.at(-1)?.branches.at(-1) ?? outside;
  let at = 0;
  for (const [start, end] of directives) {
    const kind = /^#[ \t]*(\w+)/.exec(text.slice(start, start + 24))?.[1] ?? "";
    if (!/^(?:if|ifdef|ifndef|elif\w*|else|endif)$/.test(kind)) continue;
    add(current(), balanceOf(view, at, start));
    at = end;
    if (kind.startsWith("if")) {
      stack.push({
        branches: [{ braces: 0, parens: 0 }],
        alternative: -1,
        alternativeEnd: -1,
        alternativeKind: "",
        open: [start, end],
        dead:
          kind === "if" &&
          /^#[ \t]*if[ \t]+0[ \t]*$/.test(
            text
              .slice(start, end)
              .replace(/\/[/*].*$/, "")
              .trimEnd(),
          ),
      });
    } else if (kind !== "endif") {
      const group = stack.at(-1);
      if (!group) continue;
      if (group.alternative === -1) {
        group.alternative = start;
        group.alternativeEnd = end;
        group.alternativeKind = kind;
      }
      group.branches.push({ braces: 0, parens: 0 });
    } else {
      const group = stack.pop();
      if (!group) continue;
      const uneven = group.branches.some((b) => b.braces !== 0 || b.parens !== 0);
      if (group.branches.length > 1 && uneven) {
        if (group.dead && group.branches.length === 2 && group.alternativeKind === "else") {
          // `#if 0` ... `#else` ... `#endif`: the first branch is dead, so the second one stands alone.
          spans.push([group.open[0], group.alternativeEnd], [start, end]);
          add(current(), group.branches[1] as Balance);
        } else {
          // The kept branch stands alone: the parser needs no group that holds half a block.
          spans.push(group.open, [group.alternative, end]);
          add(current(), group.branches[0] as Balance);
        }
      } else {
        for (const branch of group.branches) add(current(), branch);
      }
    }
  }
  return spans;
}

/**
 * The text that the parser reads: the `extern "C"` guards and the macros that break the grammar are
 * blanked. `macros` are the names that the caller lists. The result has the length of `source`.
 */
export function prepareCpp(source: string, macros: readonly string[]): string {
  const text = sanitiseGuards(source);
  const { spans: hidden, directives } = nonCode(text);
  const view = blank(text, hidden);
  const closes = parenMatches(view);
  return blank(text, [
    ...unbalancedBranches(text, view, directives),
    ...classKeyMacros(view),
    ...decorationMacros(view),
    ...leadingMacros(view),
    ...launchConfigurations(view),
    ...namedMacros(view, macros, closes),
    ...scopeMacros(view, closes),
  ]);
}
