/**
 * The C and C++ reader of the map engine (design section 14.7): the includes of a file, and the
 * names that the file defines or declares at file or namespace scope.
 *
 * The reader is a scanner of tokens, not a grammar. A macro has no fixed syntax, so a grammar gives
 * error nodes for a class with an export macro, for a macro call without a semicolon, and for a
 * condition with two class heads. The scanner reads the head of each statement at namespace scope
 * and skips each body, so a macro in a body has no effect.
 */

/** One `#include` line. */
export interface CppInclude {
  /** The operand as the source writes it: `"a.h"`, `<a.h>` or a macro. */
  text: string;
  /** `quote`: the folder of the file comes first. `macro`: the preprocessor makes the path. */
  form: "quote" | "angle" | "macro";
  /** The path with `/` separators. Empty for a macro. */
  path: string;
}

/** The facts of one C or C++ file. */
export interface CppModule {
  includes: CppInclude[];
  /** The names that the file gives to other files, in source order. */
  exports: string[];
  /** The kind of each export: class (also struct and union), enum, function, type or const. */
  exportKinds: Record<string, string>;
  /** The qualified names (`a::b::C`) of the exports that the file defines and not only declares. */
  definitions: string[];
  /** True when the file defines the entry function of a program. */
  hasMain: boolean;
}

/** The entry functions of a program. They have no caller in the source. */
const ENTRY_FUNCTIONS = new Set(["main", "wmain", "WinMain", "wWinMain", "DllMain"]);

const INCLUDE =
  /#[ \t]*(?:include|include_next)\b[ \t]*(?:"([^"\n]*)"|<([^>\n]*)>|([^\n]*?)(?=[ \t]*(?:\/[/*]|\n|$)))/y;
const TEXT_DIRECTIVE = /#[ \t]*(?:error|warning)\b[^\n]*/y;
/** A directive of a condition: its name and the rest of the line. */
const CONDITION = /#[ \t]*(if|ifdef|ifndef|elif|elifdef|elifndef|else|endif)\b([^\n]*)/y;
/** The next character that is not plain code: a literal, a comment, a line end or a directive. */
const SPECIAL = /["'#\n]|\/[/*]/g;
/** A raw string starts here: the prefix lies before the quote. */
const RAW_PREFIX = /(?:^|[^\w])(?:u8|[uUL])?R$/;
/** A number that ends here, so the next `'` separates its digits. */
const OPEN_NUMBER = /(?:^|[^\w'])\d[\w']*$/;

/** The line ends in `text`, as text. */
const lineEnds = (text: string): string => "\n".repeat(text.split("\n").length - 1);

/** The index after the literal that opens at `start`. A literal ends at the end of its line. */
function literalEnd(source: string, start: number): number {
  const quote = source[start];
  for (let i = start + 1; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") i++;
    else if (c === quote) return i + 1;
    else if (c === "\n") return i;
  }
  return source.length;
}

/** The index of the line end that closes the line comment at `start`. A `\` continues the line. */
function lineCommentEnd(source: string, start: number): number {
  let end = source.indexOf("\n", start);
  while (end !== -1 && source[end - 1] === "\\") end = source.indexOf("\n", end + 1);
  return end === -1 ? source.length : end;
}

/** The value of the text after `#if` when it is a literal (`0`, `false`, `1`, `true`), else null. */
function literalValue(text: string): boolean | null {
  const bare = text
    .replace(/\/\*.*?\*\/|\/\/.*$/g, "")
    .trim()
    .replace(/^\(\s*(.*?)\s*\)$/, "$1");
  if (bare === "0" || bare === "false") return false;
  return bare === "1" || bare === "true" ? true : null;
}

/**
 * The conditions that are open in a file. A branch with a literal false cannot be compiled, and a
 * branch after a literal true cannot either. Every other branch counts, because the graph knows no
 * build configuration. The includes and the names of a file follow this one rule.
 */
class Conditions {
  private readonly frames: { live: boolean; taken: boolean }[] = [];
  private dead = 0;

  /** True when no open branch is dead. */
  get live(): boolean {
    return this.dead === 0;
  }

  /** True when the innermost open branch is not dead by its own condition. */
  get branchLive(): boolean {
    return this.frames.at(-1)?.live ?? true;
  }

  /** Reads the directive `name` with the text `rest` after it. */
  read(name: string, rest: string): void {
    const value = name === "if" || name === "elif" ? literalValue(rest) : null;
    if (name === "endif") {
      if (this.frames.pop()?.live === false) this.dead--;
    } else if (name === "if" || name === "ifdef" || name === "ifndef") {
      this.frames.push({ live: value !== false, taken: value === true });
      if (value === false) this.dead++;
    } else {
      const frame = this.frames.at(-1);
      if (!frame) return;
      if (!frame.live) this.dead--;
      frame.live = !frame.taken && value !== false;
      if (value === true) frame.taken = true;
      if (!frame.live) this.dead++;
    }
  }
}

/** The code of `source` without comments and literal text, and its includes. */
function readCode(source: string): { code: string; includes: CppInclude[] } {
  const includes: CppInclude[] = [];
  const out: string[] = [];
  const conditions = new Conditions();
  let at = 0;
  // True while the current line holds spaces only: a `#` then starts a directive.
  let blank = true;
  for (;;) {
    SPECIAL.lastIndex = at;
    const match = SPECIAL.exec(source);
    const plain = source.slice(at, match ? match.index : source.length);
    out.push(plain);
    if (blank && /\S/.test(plain)) blank = false;
    if (!match) break;
    const i = match.index;
    if (match[0] === "\n") {
      out.push("\n");
      blank = true;
      at = i + 1;
    } else if (match[0] === "//") {
      at = lineCommentEnd(source, i);
      out.push(lineEnds(source.slice(i, at)));
    } else if (match[0] === "/*") {
      const close = source.indexOf("*/", i + 2);
      at = close === -1 ? source.length : close + 2;
      out.push(" ", lineEnds(source.slice(i, at)));
    } else if (match[0] === "#") {
      // A `\\` before a line end joins the lines of a directive.
      const lineEnd = blank ? lineCommentEnd(source, i) : i;
      const line = source.slice(i, lineEnd);
      const joined = line.includes("\\\n") ? line.replaceAll("\\\n", "") : line;
      INCLUDE.lastIndex = 0;
      CONDITION.lastIndex = 0;
      TEXT_DIRECTIVE.lastIndex = 0;
      const include = blank ? INCLUDE.exec(joined) : null;
      const condition = blank && !include ? CONDITION.exec(joined) : null;
      if (include) {
        const [, quoted, angled, macro] = include;
        const path = (quoted ?? angled ?? "").trim().replaceAll("\\", "/");
        if (conditions.live) {
          if (quoted !== undefined) includes.push({ text: `"${quoted}"`, form: "quote", path });
          else if (angled !== undefined) {
            includes.push({ text: `<${angled}>`, form: "angle", path });
          } else includes.push({ text: (macro ?? "").trim(), form: "macro", path });
        }
        at = joined === line ? i + INCLUDE.lastIndex : lineEnd;
        if (joined !== line) out.push(lineEnds(line));
      } else if (blank && TEXT_DIRECTIVE.test(joined)) {
        at = joined === line ? i + TEXT_DIRECTIVE.lastIndex : lineEnd;
        if (joined !== line) out.push(lineEnds(line));
      } else {
        if (condition) conditions.read(condition[1] as string, condition[2] as string);
        out.push("#");
        at = i + 1;
      }
      blank = false;
    } else {
      const before = source.slice(Math.max(0, i - 40), i);
      if (match[0] === "'" && OPEN_NUMBER.test(before)) {
        at = i + 1;
        continue;
      }
      if (match[0] === '"' && RAW_PREFIX.test(before)) {
        const open = source.indexOf("(", i);
        const close = `)${source.slice(i + 1, open)}"`;
        const end = open === -1 ? -1 : source.indexOf(close, open);
        at = end === -1 ? source.length : end + close.length;
      } else at = literalEnd(source, i);
      out.push('""', lineEnds(source.slice(i, at)));
      blank = false;
    }
  }
  return { code: out.join(""), includes };
}

/** `source` without comments, and with empty literals. Each line end stays. */
export function maskCpp(source: string): string {
  return readCode(source).code;
}

/**
 * A branch of a condition: its lines, and the braces of them. `net` is the open braces minus the
 * closed ones. `min` is the least value of `net` after any line, and it starts at 0.
 */
interface Branch {
  /** A line of code, or the kept branches of a condition inside this branch. */
  items: (string | Branch[])[];
  net: number;
  min: number;
}

const newBranch = (): Branch => ({ items: [], net: 0, min: 0 });

/** True when the branch closes each brace that it opens, and opens each brace that it closes. */
const isBalanced = (branch: Branch): boolean => branch.min >= 0 && branch.net === 0;

/** Adds a line of code to `branch`. */
function addLine(branch: Branch, line: string): void {
  branch.items.push(line);
  for (const brace of line.match(/[{}]/g) ?? []) {
    branch.net += brace === "{" ? 1 : -1;
    branch.min = Math.min(branch.min, branch.net);
  }
}

/** Adds the kept branches of a condition to `branch`. Each line is counted once. */
function addGroup(branch: Branch, kept: readonly Branch[]): void {
  branch.items.push([...kept]);
  for (const part of kept) {
    branch.min = Math.min(branch.min, branch.net + part.min);
    branch.net += part.net;
  }
}

/** The lines of `branch`, with the kept branches of each condition in place. */
function linesOf(branch: Branch): string[] {
  const lines: string[] = [];
  const stack = [{ items: branch.items, at: 0 }];
  for (let frame = stack.at(-1); frame; frame = stack.at(-1)) {
    const item = frame.items[frame.at++];
    if (item === undefined) stack.pop();
    else if (typeof item === "string") lines.push(item);
    else
      for (let i = item.length - 1; i >= 0; i--) stack.push({ items: item[i]?.items ?? [], at: 0 });
  }
  return lines;
}

/**
 * `code` without its directives. Each branch of a condition stays when every branch has balanced
 * braces. Otherwise only the first branch stays, because two heads of one body would open the body
 * twice. A branch that cannot be compiled (`Conditions`) does not stay. The time is linear in the
 * size of the code, also for conditions in conditions.
 */
function dropDirectives(code: string): string {
  if (!code.includes("#")) return code;
  const top = newBranch();
  const open: { outer: Branch; branches: Branch[] }[] = [];
  let current = top;
  const conditions = new Conditions();
  const close = (): void => {
    const group = open.pop();
    if (!group) return;
    addGroup(
      group.outer,
      group.branches.every(isBalanced) ? group.branches : group.branches.slice(0, 1),
    );
    current = group.outer;
  };
  const lines = code.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    const directive = /^\s*#\s*(\w*)\s*(.*)/.exec(line);
    if (!directive) {
      addLine(current, line);
      continue;
    }
    while (lines[i]?.trimEnd().endsWith("\\")) i++;
    const [, name = "", rest = ""] = directive;
    conditions.read(name, rest);
    if (name === "if" || name === "ifdef" || name === "ifndef") {
      const branch = newBranch();
      open.push({ outer: current, branches: conditions.branchLive ? [branch] : [] });
      current = branch;
    } else if (/^(?:else|elif|elifdef|elifndef)$/.test(name)) {
      current = newBranch();
      if (conditions.branchLive) open.at(-1)?.branches.push(current);
    } else if (name === "endif") close();
  }
  while (open.length > 0) close();
  return linesOf(top).join("\n");
}

/** One token of a statement head. A skipped body or initialiser is the token `{}`. */
interface Token {
  text: string;
  /** True for the first token of a line. */
  fresh: boolean;
}

const TOKEN = /(\s*)([A-Za-z_]\w*|\d[\w.]*|::|->|""|[^\s\w])/y;
const IDENTIFIER = /^[A-Za-z_]\w*$/;
const TYPE_KEYWORDS = new Set(["class", "struct", "union", "enum"]);
/** Words before a function name that give no type. */
const SPECIFIERS = new Set(["inline", "extern", "constexpr", "consteval", "virtual", "explicit"]);
/** Words after the parameter list of a function. */
const TRAILERS = new Set([
  "const",
  "volatile",
  "noexcept",
  "override",
  "final",
  "throw",
  "try",
  "requires",
  "asm",
]);
/** Words that stand before a `(` and are no function name. */
const NO_FUNCTION = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "sizeof",
  "requires",
  "noexcept",
  "decltype",
  "static_assert",
  "_Static_assert",
  "void",
  "int",
  "char",
  "bool",
  "auto",
  "const",
]);
/** An attribute with arguments, which can stand before a name. */
const ATTRIBUTES = new Set(["__attribute__", "__declspec", "alignas", "_Alignas", "__pragma"]);
/** A name in the form of a macro. */
const MACRO_NAME = /^[A-Z][A-Z0-9_]+$/;
/** The start of an argument that is a value. A parameter list starts with a type. */
const VALUE = /^(?:\d|""|-)/;
const CLOSERS: Readonly<Record<string, string>> = { "(": ")", "[": "]", "<": ">" };

/** The index of the token that closes the bracket at `open`, or the last index. */
function closerOf(tokens: readonly Token[], open: number): number {
  const closer = CLOSERS[(tokens[open] as Token).text] as string;
  for (let i = open + 1; i < tokens.length; i++) {
    const text = (tokens[i] as Token).text;
    if (text === closer) return i;
    // A `<` in a parenthesis is an operator, so only a template list nests angle brackets.
    if (text === "(" || text === "[" || (text === "<" && closer === ">")) i = closerOf(tokens, i);
  }
  return tokens.length - 1;
}

/** `head` without its template headers, attributes and language-linkage literal. */
function clean(head: readonly Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < head.length; i++) {
    const { text } = head[i] as Token;
    const next = head[i + 1]?.text;
    if (text === "template" && next === "<") i = closerOf(head, i + 1);
    else if (text === "[" && next === "[") i = closerOf(head, i);
    else if (ATTRIBUTES.has(text) && next === "(") i = closerOf(head, i + 1);
    else if (text === '""' && out.at(-1)?.text === "extern") out.pop();
    else out.push(head[i] as Token);
  }
  return out;
}

/** The indexes of the tokens outside every bracket, and of the brackets themselves. */
function outerIndexes(tokens: readonly Token[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    out.push(i);
    const text = (tokens[i] as Token).text;
    const opensList = text === "<" && IDENTIFIER.test(tokens[i - 1]?.text ?? "");
    if (text === "(" || text === "[" || opensList) {
      i = closerOf(tokens, i);
      out.push(i);
    }
  }
  return out;
}

/** The index of the `=` that starts an initialiser, or -1. */
function assignIndex(tokens: readonly Token[]): number {
  for (const i of outerIndexes(tokens)) {
    const text = (tokens[i] as Token).text;
    if (text === "operator") return -1;
    if (text === "=") return i;
  }
  return -1;
}

/** Reads the head of a type with a body from its keyword at `start`. A null name is no export. */
function typeHead(
  tokens: readonly Token[],
  start: number,
): { name: string | null; kind: string } | undefined {
  let name: string | null = null;
  let special = false;
  for (let i = start + 1; i < tokens.length; i++) {
    const { text } = tokens[i] as Token;
    if (text === ":") break;
    if (TYPE_KEYWORDS.has(text) || text === "final") continue;
    if (text === "::") special = true;
    else if (text === "<") {
      special = true;
      i = closerOf(tokens, i);
    } else if (!IDENTIFIER.test(text)) return undefined;
    else if (tokens[i + 1]?.text !== "(") name = text;
    else {
      // `FOO_API(2) Bar` has a name after the call. `make(int)` has none: it is a function.
      i = closerOf(tokens, i + 1);
      if (!IDENTIFIER.test(tokens[i + 1]?.text ?? "")) return undefined;
    }
  }
  return { name: special ? null : name, kind: tokens[start]?.text === "enum" ? "enum" : "class" };
}

/** The name of the function that a statement head declares, or null. */
function functionName(tokens: readonly Token[]): string | null {
  // The parentheses outside every bracket. A macro call before the declaration moves the start.
  const parens = outerIndexes(tokens).filter((i) => tokens[i]?.text === "(");
  const last = parens.at(-1) ?? -1;
  let from = 0;
  let typed = false;
  let at = 0;
  for (;;) {
    while (parens[at] !== undefined && (parens[at] as number) < from) at++;
    const open = parens[at];
    if (open === undefined) return null;
    const before = tokens.slice(from, open);
    if (before.some((t) => /^(?:operator|friend|static|~)$/.test(t.text))) return null;
    const close = closerOf(tokens, open);
    const after = tokens[close + 1];
    const later = last > close;
    if (after && later && IDENTIFIER.test(after.text) && !TRAILERS.has(after.text)) {
      // A macro call before the declaration. On the same line, the call can be the return type.
      typed = !after.fresh;
      from = close + 1;
      continue;
    }
    if (tokens[open + 1]?.text === "*") {
      // `void (*f(int))(int)`: a function that returns a function pointer.
      const inner = tokens[open + 2]?.text ?? "";
      return tokens[open + 3]?.text === "(" && IDENTIFIER.test(inner) ? inner : null;
    }
    const name = before.at(-1);
    if (!name || !IDENTIFIER.test(name.text) || NO_FUNCTION.has(name.text)) return null;
    if (before.at(-2)?.text === "::") return null;
    const type = before.slice(0, -1).filter((t) => !SPECIFIERS.has(t.text));
    if (type.length === 0 && !typed) return null;
    // A word in capitals on its own line, and then a call in capitals: two macros.
    const loneMacro = type.length === 1 && MACRO_NAME.test(type[0]?.text ?? "") && name.fresh;
    if (loneMacro && MACRO_NAME.test(name.text)) return null;
    return name.text;
  }
}

/** The names of a `typedef` statement, from the tokens after the word. */
function typedefNames(tokens: readonly Token[]): string[] {
  const names: string[] = [];
  let part: Token[] = [];
  const flush = (): void => {
    // `void (*name)(int)` and `void (name)(int)` hold the name in a parenthesis.
    const open = part.findIndex(
      (t, i) => t.text === "(" && (part[i + 1]?.text === "*" || part[i + 2]?.text === ")"),
    );
    const wrapped = open !== -1 && part.slice(open).filter((t) => t.text === "(").length > 1;
    const list = wrapped ? part.slice(open + 1) : part;
    const end = list.findIndex((t) => t.text === "[" || t.text === "(" || t.text === ")");
    const words = (end === -1 ? list : list.slice(0, end)).map((t) => t.text);
    const name = words.filter((word) => IDENTIFIER.test(word)).at(-1);
    if (name !== undefined) names.push(name);
    part = [];
  };
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] as Token;
    if (token.text === "<") i = closerOf(tokens, i);
    else if (token.text === ",") flush();
    else if (token.text !== "(") part.push(token);
    else {
      const close = closerOf(tokens, i);
      part.push(...tokens.slice(i, close + 1));
      i = close;
    }
  }
  flush();
  return names;
}

/** The name of a constant that the tokens before its initialiser declare, or null. */
function constantName(left: readonly Token[]): string | null {
  const outer = outerIndexes(left).map((i) => left[i] as Token);
  if (!outer.some((t) => t.text === "const" || t.text === "constexpr")) return null;
  const end = outer.findIndex((t) => t.text === "[" || t.text === "{}");
  const list = end === -1 ? outer : outer.slice(0, end);
  const name = list.at(-1)?.text ?? "";
  return IDENTIFIER.test(name) && list.length > 1 && list.at(-2)?.text !== "::" ? name : null;
}

/** Records the names of the statements of a file at file and namespace scope. */
class Scanner {
  readonly kinds = new Map<string, string>();
  readonly definitions = new Set<string>();
  hasMain = false;
  /** The open namespaces: a name, null for a private one, and "" for a linkage block. */
  private readonly scopes: (string | null)[] = [];
  private at = 0;

  constructor(
    private readonly code: string,
    private readonly header: boolean,
  ) {}

  /** Adds `name` unless it is null or private. */
  private add(name: string | null, kind: string, defines: boolean): void {
    if (name === null || this.scopes.includes(null)) return;
    if (!this.kinds.has(name)) this.kinds.set(name, kind);
    if (defines) this.definitions.add([...this.scopes.filter((s) => s), name].join("::"));
  }

  /** Adds the function of a statement head, or notes the entry function of a program. */
  private addFunction(tokens: readonly Token[], defines: boolean): void {
    const name = functionName(tokens);
    if (name !== null && ENTRY_FUNCTIONS.has(name)) {
      if (defines) this.hasMain = true;
    } else this.add(name, "function", defines);
  }

  /** Moves after the brace that closes the block whose `{` lies before the current position. */
  private skipBlock(): void {
    const brace = /[{}]/g;
    brace.lastIndex = this.at;
    let depth = 1;
    while (depth > 0) {
      const match = brace.exec(this.code);
      if (!match) {
        this.at = this.code.length;
        return;
      }
      depth += match[0] === "{" ? 1 : -1;
    }
    this.at = brace.lastIndex;
  }

  /** Reads a `{` at depth 0 after `raw`. Returns the head that goes on after the brace. */
  private brace(raw: readonly Token[], fresh: boolean): Token[] {
    const head = clean(raw);
    const words = head.map((t) => t.text);
    if (head.length === 0 && raw.some((t) => t.text === "extern")) {
      this.scopes.push("");
      return [];
    }
    const space = words.indexOf("namespace");
    if (space !== -1) {
      const parts = words.slice(space + 1).filter((w) => IDENTIFIER.test(w) && w !== "inline");
      this.scopes.push(parts.length > 0 ? parts.join("::") : null);
      return [];
    }
    this.skipBlock();
    const body: Token = { text: "{}", fresh };
    if (assignIndex(head) !== -1) return [...head, body];
    const keyword = outerIndexes(head).find((i) => TYPE_KEYWORDS.has((head[i] as Token).text));
    const type = keyword === undefined ? undefined : typeHead(head, keyword);
    if (type) {
      this.add(type.name, type.kind, true);
      return words.includes("typedef") ? [{ text: "typedef", fresh }, body] : [body];
    }
    const last = words.at(-1) ?? "";
    if (!words.includes("(") && (IDENTIFIER.test(last) || last === "]")) return [...head, body];
    this.addFunction(head, true);
    return [];
  }

  /** Reads the statement `raw`, which ends with a `;`. */
  private statement(raw: readonly Token[]): void {
    const head = clean(raw);
    const words = head.map((t) => t.text);
    if (head.length === 0 || words[0] === "{}" || words.includes("friend")) return;
    const typedef = words.indexOf("typedef");
    if (typedef !== -1) {
      for (const name of typedefNames(head.slice(typedef + 1))) this.add(name, "type", true);
      return;
    }
    const assign = assignIndex(head);
    for (const word of ["using", "concept"]) {
      const at = words.indexOf(word);
      if (at === -1) continue;
      if (assign > at) this.add(words[at + 1] ?? null, "type", true);
      return;
    }
    if (words.includes("namespace") || words[0] === "template") return;
    const initialised = assign !== -1 || words.at(-1) === "{}";
    if (initialised || (words.includes("extern") && !words.includes("("))) {
      // A constant of a source file has internal linkage, so no other file can use it.
      const left = assign === -1 ? head : head.slice(0, assign);
      if (this.header) this.add(constantName(left), "const", initialised);
      return;
    }
    // A declaration in a source file repeats a name of another file, so it is no export.
    if (!this.header) return;
    // `const Foo ZERO(0, 0);` starts with a value, so it is a constant and no function.
    const call = head.findIndex((t, i) => t.text === "(" && VALUE.test(head[i + 1]?.text ?? ""));
    if (call > 0) this.add(constantName(head.slice(0, call)), "const", true);
    else this.addFunction(head, false);
  }

  /** Reads every statement. */
  scan(): void {
    let head: Token[] = [];
    let depth = 0;
    for (;;) {
      TOKEN.lastIndex = this.at;
      const match = TOKEN.exec(this.code);
      if (!match) return;
      this.at = TOKEN.lastIndex;
      const text = match[2] as string;
      const fresh = head.length === 0 || (match[1] as string).includes("\n");
      if (text === ";") {
        // A `;` in a parenthesis at this scope comes from a macro. The scan starts again after it.
        if (depth === 0) this.statement(head);
        head = [];
        depth = 0;
      } else if (text === "{") {
        if (depth === 0) head = this.brace(head, fresh);
        else {
          this.skipBlock();
          head.push({ text: "{}", fresh });
        }
      } else if (text === "}" && depth === 0) {
        this.scopes.pop();
        head = [];
      } else {
        if (text === "(" || text === "[") depth++;
        else if (text === ")" || text === "]") depth = Math.max(0, depth - 1);
        head.push({ text, fresh });
      }
    }
  }
}

/** Reads a C or C++ file. `header` is true for a file that other files include. */
export function parseCpp(source: string, header: boolean): CppModule {
  const { code, includes } = readCode(source);
  const scanner = new Scanner(dropDirectives(code), header);
  scanner.scan();
  return {
    includes,
    exports: [...scanner.kinds.keys()],
    exportKinds: Object.fromEntries(scanner.kinds),
    definitions: [...scanner.definitions],
    hasMain: scanner.hasMain,
  };
}
