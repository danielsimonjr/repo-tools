/**
 * Reads the public exports of a repository with its own TypeScript compiler (design section 18.3).
 *
 * The compiler gives the inferred types, the merged declarations and the documentation text. No
 * build of the repository is necessary. An export that the compiler cannot resolve is an error:
 * the pages never leave an export out without a message.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import type { Node } from "typescript/ast";
import type {
  Checker,
  NodeHandle,
  Program,
  Signature,
  Symbol as TsSymbol,
  Type,
} from "typescript/sync";
import { extractReExports } from "../depgraph/api-surface.ts";
import type { Compiler } from "./compiler.ts";
import { docParts } from "./jsdoc.ts";
import { type ApiSymbol, type Member, pageOf, type SymbolKind, slugify } from "./model.ts";
import { withCompilerPipes } from "./pipes.ts";
import type { ApiConfig, ApiEntry } from "./settings.ts";

/** The length at which a page cuts the text of a type, for each place. */
const TYPE_LIMITS = { alias: 600, constant: 400, member: 200 } as const;

/** The number of links to related exports: the start limit of the second source, and the most. */
const RELATED = { few: 4, most: 6 } as const;

/** Diagnostic codes of a module or an exported name that does not exist. */
const UNRESOLVED_CODES: ReadonlySet<number> = new Set([2305, 2307, 2614, 2724, 2792]);

const toPosix = (path: string): string => path.replaceAll("\\", "/");

const cut = (text: string, limit: number): string =>
  text.length > limit ? `${text.slice(0, limit - 3)}...` : text;

/** Removes the module qualifiers of a type text. They can hold a local path. */
export function cleanType(text: string): string {
  return text
    .replace(/import\((["'`])[^"'`]*\1\)\./g, "")
    .replace(/import\((["'`])[^"'`]*\1\)/g, 'import("...")');
}

/**
 * Removes `| undefined` from an optional parameter, because its `?` says it. A type that holds
 * brackets or a comma stays as it is.
 */
export function trimOptional(signature: string): string {
  return signature.replace(/(\w\?: [^,:(){}<>]*?) \| undefined(?=[,)])/g, "$1");
}

/** Orders names without regard to case, then the lower-case form first. The locale has no part. */
export function compareNames(a: string, b: string): number {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  if (x !== y) return x < y ? -1 : 1;
  return a === b ? 0 : a > b ? -1 : 1;
}

/** Reads a JSON object, or returns undefined when the file does not exist. */
export function readJson(path: string): Record<string, unknown> | undefined {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
}

/** Returns the source entry of each workspace package: the settings, then the found packages. */
export function workspaceSources(root: string, config: ApiConfig): Record<string, string> {
  const paths: Record<string, string> = {};
  for (const [name, path] of Object.entries(config.workspacePaths)) paths[name] = join(root, path);
  const field = readJson(join(root, "package.json"))?.workspaces;
  const globs = Array.isArray(field) ? field : (field as { packages?: unknown })?.packages;
  for (const glob of Array.isArray(globs) ? globs.map(String) : []) {
    const parent = glob.replace(/\/\*+$/, "");
    if (parent.includes("*") || parent.startsWith("!")) continue;
    const dir = join(root, parent);
    if (!existsSync(dir)) continue;
    const dirs = parent === glob ? [dir] : readdirSync(dir).map((name) => join(dir, name));
    for (const pkgDir of dirs) {
      const name = readJson(join(pkgDir, "package.json"))?.name;
      const source = join(pkgDir, "src", "index.ts");
      if (typeof name === "string" && !paths[name] && existsSync(source)) paths[name] = source;
    }
  }
  return paths;
}

/** Returns the category of a source file: a rule of the settings, else its folder below `src`. */
export function categoryOf(sourceFile: string, rules: Readonly<Record<string, string>>): string {
  for (const [part, name] of Object.entries(rules)) if (sourceFile.includes(part)) return name;
  const folder = /(?:^|\/)src\/([^/]+)\//.exec(sourceFile);
  if (folder?.[1]) return folder[1];
  const file = /(?:^|\/)src\/([^/.]+)\.[cm]?tsx?$/.exec(sourceFile)?.[1];
  if (file) return file === "index" ? "root" : (file.split("-")[0] ?? file);
  return "general";
}

/** Returns the source file of a relative module specifier, or undefined. */
function sourceOf(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  const stem = base.replace(/\.([cm]?)jsx?$/, "");
  const candidates = [
    base,
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.mts`,
    `${base}.ts`,
    `${base}.tsx`,
  ];
  candidates.push(join(base, "index.ts"));
  return candidates.find((path) => /\.[cm]?tsx?$/.test(path) && existsSync(path));
}

/** Returns the files with re-exports that `entry` reaches, `entry` included. */
function barrels(entry: string, workspace: Readonly<Record<string, string>>): string[] {
  const seen = new Set([entry]);
  const out: string[] = [];
  for (const file of seen) {
    const found = extractReExports(readFileSync(file, "utf8"));
    if (found.length > 0 || file === entry) out.push(file);
    for (const { from } of found) {
      const next = from.startsWith(".") ? sourceOf(file, from) : workspace[from];
      if (next) seen.add(next);
    }
  }
  return out;
}

/** The reader of one program: the exports of one or more entries with the same tsconfig. */
class Reader {
  private readonly checker: Checker;

  constructor(
    private readonly ts: Compiler["ts"],
    private readonly root: string,
    private readonly program: Program,
    /** True when an optional property and `undefined` differ (`exactOptionalPropertyTypes`). */
    private readonly exactOptional: boolean,
  ) {
    this.checker = program.getProject().checker;
  }

  private has(symbol: TsSymbol, flag: number): boolean {
    return (symbol.flags & flag) !== 0;
  }

  private target(symbol: TsSymbol): TsSymbol {
    return this.has(symbol, this.ts.SymbolFlags.Alias)
      ? this.checker.getAliasedSymbol(symbol)
      : symbol;
  }

  private handle(symbol: TsSymbol): NodeHandle | undefined {
    return symbol.valueDeclaration ?? symbol.declarations[0];
  }

  /** True when the declaration is a file of the repository and not of a library. */
  private isOwn(handle: NodeHandle): boolean {
    const path = String(handle.path).toLowerCase();
    return (
      path.startsWith(`${toPosix(this.root).toLowerCase()}/`) && !path.includes("/node_modules/")
    );
  }

  private typeText(type: Type, node: Node, limit?: number): string {
    const flags =
      this.ts.TypeFormatFlags.NoTruncation |
      this.ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;
    const text = cleanType(this.checker.typeToString(type, node, flags));
    return limit === undefined ? text : cut(text, limit);
  }

  private signatureText(signature: Signature, node: Node): string {
    const flags =
      this.ts.TypeFormatFlags.NoTruncation |
      this.ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;
    return trimOptional(cleanType(this.checker.signatureToString(signature, node, flags)));
  }

  private calls(type: Type): readonly Signature[] {
    return this.checker.getSignaturesOfType(type, this.ts.SignatureKind.Call);
  }

  private constructs(type: Type): readonly Signature[] {
    return this.checker.getSignaturesOfType(type, this.ts.SignatureKind.Construct);
  }

  private kindOf(symbol: TsSymbol, type: Type | undefined): SymbolKind {
    const F = this.ts.SymbolFlags;
    if (this.has(symbol, F.Class)) return "class";
    if (this.has(symbol, F.Enum)) return "enum";
    if (this.has(symbol, F.Function)) return "function";
    if (this.has(symbol, F.Variable)) {
      const callable = type && this.calls(type).length > 0 && this.constructs(type).length === 0;
      return callable ? "function" : "const";
    }
    if (this.has(symbol, F.Interface)) return "interface";
    if (this.has(symbol, F.TypeAlias)) return "type";
    if (this.has(symbol, F.Module)) return "namespace";
    return "const";
  }

  private callForm(name: string, kind: SymbolKind, type: Type | undefined): string {
    if (kind === "namespace" || kind === "const") return name;
    if (kind !== "function" && kind !== "class") return `${kind} ${name}`;
    const first = type && (kind === "class" ? this.constructs(type) : this.calls(type))[0];
    const names = (first?.getParameters() ?? []).map((param) => {
      const node = param.valueDeclaration?.resolve() as
        | (Node & { questionToken?: unknown; initializer?: unknown; dotDotDotToken?: unknown })
        | undefined;
      const optional = node?.questionToken || node?.initializer;
      return `${node?.dotDotDotToken ? "..." : ""}${param.name}${optional ? "?" : ""}`;
    });
    return `${kind === "class" ? "new " : ""}${name}(${names.join(", ")})`;
  }

  /** The declarations of the type side of a symbol, as source text without `export`. */
  private typeDeclarations(symbol: TsSymbol, name: string): string[] {
    const out: string[] = [];
    for (const handle of symbol.declarations) {
      const node = handle.resolve();
      const text = node?.getText().replace(/^(?:export\s+|default\s+|declare\s+)+/, "") ?? "";
      if (/^type\s/.test(text)) {
        out.push(cut(text.replaceAll("\r\n", "\n").trim(), TYPE_LIMITS.alias));
      } else if (/^interface\s/.test(text)) {
        const line = `interface ${name}${typeParameters(node)}`;
        if (!out.includes(line)) out.push(line);
      }
    }
    return out;
  }

  private signatures(
    name: string,
    kind: SymbolKind,
    symbol: TsSymbol,
    type: Type | undefined,
    node: Node,
  ): string[] {
    const typeSide = this.typeDeclarations(symbol, name);
    if (kind === "function" && type) {
      const lines = this.calls(type).map((s) => `function ${name}${this.signatureText(s, node)}`);
      return [...lines, ...typeSide];
    }
    if (kind === "class" && type) {
      const lines = this.constructs(type).map(
        (s) => `new ${name}${this.signatureText(s, node).replace(/^new\s*/, "")}`,
      );
      return [`class ${name}${typeParameters(node)}`, ...lines];
    }
    if (kind === "enum") {
      const members = (node as Node & { members?: readonly Node[] }).members ?? [];
      return [`enum ${name} { ${members.map((m) => m.getText().trim()).join(", ")} }`];
    }
    if (kind === "const" && type) {
      return [`const ${name}: ${this.typeText(type, node, TYPE_LIMITS.constant)}`, ...typeSide];
    }
    return typeSide.length > 0 ? typeSide : [`${kind} ${name}`];
  }

  private member(symbol: TsSymbol, isStatic: boolean): Omit<Member, "anchor"> | undefined {
    const { name } = symbol;
    const handle = this.handle(symbol);
    if (/^[_#]/.test(name) || !handle || !this.isOwn(handle)) return undefined;
    const node = handle.resolve() as (Node & { modifiers?: readonly Node[] }) | undefined;
    if (!node) return undefined;
    const modifiers = new Set((node.modifiers ?? []).map((m) => m.getText()));
    if (modifiers.has("private") || modifiers.has("protected")) return undefined;
    const type = this.checker.getTypeOfSymbolAtLocation(symbol, node);
    const F = this.ts.SymbolFlags;
    const optional = this.has(symbol, F.Optional) ? "?" : "";
    const start = `${isStatic ? "static " : ""}${modifiers.has("readonly") ? "readonly " : ""}`;
    // The type of an optional method is a union with `undefined`, which has no call signature.
    const callable = optional ? this.checker.getNonNullableType(type) : type;
    const calls = this.has(symbol, F.Method) ? this.calls(callable) : [];
    const signatures =
      calls.length > 0
        ? calls.map((s) => `${start}${name}${optional}${this.signatureText(s, node)}`)
        : [`${start}${name}${optional}: ${this.propertyType(type, node, optional !== "")}`];
    return { name, isStatic, signatures, summary: this.summary(symbol) };
  }

  /** The type of a property. The `?` of an optional one already says `| undefined`. */
  private propertyType(type: Type, node: Node, optional: boolean): string {
    const text = this.typeText(type, node);
    return cut(
      optional && !this.exactOptional ? text.replace(/ \| undefined$/, "") : text,
      TYPE_LIMITS.member,
    );
  }

  private summary(symbol: TsSymbol): string {
    return docParts(symbol.getDocumentationComment(this.checker), [])
      .details.reduce((all, next) => `${all} ${next}`, this.firstLine(symbol))
      .trim();
  }

  private firstLine(symbol: TsSymbol): string {
    return docParts(symbol.getDocumentationComment(this.checker), []).summary;
  }

  /** The call, construct and index signatures of an interface. They have no name. */
  private unnamed(type: Type, node: Node): Omit<Member, "anchor">[] {
    const rows: Array<[string, string[]]> = [
      ["call", this.calls(type).map((s) => this.signatureText(s, node))],
      [
        "new",
        this.constructs(type).map(
          (s) => `new ${this.signatureText(s, node).replace(/^new\s*/, "")}`,
        ),
      ],
      [
        "index",
        this.checker
          .getIndexInfosOfType(type)
          .map(
            (info) =>
              `${info.isReadonly ? "readonly " : ""}[key: ${this.typeText(info.keyType, node)}]: ${this.typeText(info.valueType, node, TYPE_LIMITS.member)}`,
          ),
      ],
    ];
    return rows
      .filter(([, signatures]) => signatures.length > 0)
      .map(([name, signatures]) => ({ name, isStatic: false, signatures, summary: "" }));
  }

  private namespaceMember(symbol: TsSymbol): Omit<Member, "anchor"> | undefined {
    const target = this.target(symbol);
    const node = this.handle(target)?.resolve();
    if (!node) return undefined;
    const isValue = this.has(target, this.ts.SymbolFlags.Value);
    const type = isValue ? this.checker.getTypeOfSymbolAtLocation(target, node) : undefined;
    const kind = this.kindOf(target, type);
    const signatures =
      kind === "function" && type
        ? this.calls(type).map((s) => `function ${symbol.name}${this.signatureText(s, node)}`)
        : kind === "const" && type
          ? [`const ${symbol.name}: ${this.typeText(type, node, TYPE_LIMITS.member)}`]
          : [`${kind} ${symbol.name}`];
    return { name: symbol.name, isStatic: false, signatures, summary: this.summary(target) };
  }

  private members(kind: SymbolKind, symbol: TsSymbol, node: Node): Member[] {
    const found: Array<Omit<Member, "anchor"> | undefined> = [];
    if (kind === "namespace") {
      for (const item of this.checker.getExportsOfModule(symbol)) {
        found.push(this.namespaceMember(item));
      }
      found.sort((a, b) => compareNames(a?.name ?? "", b?.name ?? ""));
    } else if (kind === "class" || kind === "interface") {
      if (kind === "class") {
        for (const item of symbol.getExports().values()) {
          if (item.name !== "prototype") found.push(this.member(item, true));
        }
      }
      const type = this.checker.getDeclaredTypeOfSymbol(symbol);
      if (kind === "interface") found.push(...this.unnamed(type, node));
      for (const item of this.checker.getPropertiesOfType(type)) {
        found.push(this.member(item, false));
      }
    }
    const used = new Set<string>();
    return found.flatMap((item) => {
      if (!item) return [];
      const base = `member-${slugify(item.isStatic ? `static-${item.name}` : item.name)}`;
      let anchor = base;
      for (let n = 2; used.has(anchor); n++) anchor = `${base}-${n}`;
      used.add(anchor);
      return [{ ...item, anchor }];
    });
  }

  /** Throws when one of `files` names a module or an export that does not exist. */
  checkImports(files: readonly string[]): void {
    const problems: string[] = [];
    for (const file of files) {
      for (const d of this.program.getSemanticDiagnostics(file)) {
        if (!UNRESOLVED_CODES.has(d.code)) continue;
        const rel = toPosix(relative(this.root, file));
        problems.push(`${rel}: ${this.ts.flattenDiagnosticMessage(d, " ")}`);
      }
    }
    if (problems.length > 0) {
      const list = problems.slice(0, 10).map((p) => `\n  ${cleanType(p)}`);
      throw new Error(
        `${problems.length} import or export does not resolve, so the pages would have missing exports or wrong types. Install the dependencies of the repository, or correct the source:${list.join("")}`,
      );
    }
  }

  read(entry: ApiEntry, packageName: string, config: ApiConfig): ApiSymbol[] {
    const path = toPosix(join(this.root, entry.entryFile));
    const file = this.program.getSourceFile(path);
    const module = file && this.checker.getSymbolOfSourceFile(path);
    if (!module) throw new Error(`entry '${entry.id}': ${entry.entryFile} is not a module`);
    const exclude = new Set(entry.exclude);
    const out: ApiSymbol[] = [];
    for (const exported of this.checker.getExportsOfModule(module)) {
      const { name } = exported;
      if (exclude.has(name)) continue;
      const symbol = this.target(exported);
      const node = this.handle(symbol)?.resolve();
      if (!node) throw new Error(`entry '${entry.id}': the export '${name}' does not resolve`);
      const doc = docParts(
        symbol.getDocumentationComment(this.checker),
        symbol.getJsDocTags(this.checker),
      );
      if (doc.internal && !config.includeInternal) continue;
      const isValue = this.has(symbol, this.ts.SymbolFlags.Value);
      const type = isValue ? this.checker.getTypeOfSymbolAtLocation(symbol, node) : undefined;
      const kind = this.kindOf(symbol, type);
      const members = this.members(kind, symbol, node);
      const source = node.getSourceFile();
      const sourceFile = toPosix(relative(this.root, source.fileName));
      const category = categoryOf(sourceFile, entry.categories ?? config.categories);
      out.push({
        name,
        entryId: entry.id,
        packageName,
        subpath: entry.subpath,
        kind,
        typeOnly: !isValue,
        callForm: this.callForm(name, kind, type),
        signatures:
          kind === "namespace"
            ? [
                `namespace ${name} {`,
                ...members.flatMap((m) => m.signatures.map((s) => `  ${s};`)),
                "}",
              ]
            : this.signatures(name, kind, symbol, type, node),
        members,
        doc,
        definition: doc.summary,
        unverified: !doc.summary,
        sourceFile,
        sourceLine: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        category,
        categorySlug: slugify(category),
        fileSlug: name,
        seeAlso: [],
        examples: doc.examples,
        details: doc.details,
      });
    }
    return out;
  }
}

/** Returns the type parameter list of a declaration as source text, or an empty text. */
function typeParameters(node: Node | undefined): string {
  const list = (node as (Node & { typeParameters?: readonly Node[] }) | undefined)?.typeParameters;
  return list?.length ? `<${list.map((p) => p.getText()).join(", ")}>` : "";
}

/** Gives each page a file name that is unique without regard to case. `index` is reserved. */
export function assignFileNames(symbols: readonly ApiSymbol[]): void {
  const used = new Set<string>();
  for (const sym of symbols) {
    const folder = `${sym.entryId}/${sym.categorySlug}`;
    used.add(`${folder}/index`);
    let slug = sym.name;
    for (let n = 2; used.has(`${folder}/${slug.toLowerCase()}`); n++) {
      slug = `${sym.name}-${sym.kind}-${n}`;
    }
    used.add(`${folder}/${slug.toLowerCase()}`);
    sym.fileSlug = slug;
  }
}

/** Links each symbol to others: those of its source file, then those of its category. */
function relate(symbols: readonly ApiSymbol[]): void {
  const groups = new Map<string, ApiSymbol[]>();
  const keys = (s: ApiSymbol) => [
    `file:${s.sourceFile}`,
    `category:${s.entryId}/${s.categorySlug}`,
  ];
  for (const sym of symbols) {
    for (const key of keys(sym)) groups.set(key, [...(groups.get(key) ?? []), sym]);
  }
  for (const sym of symbols) {
    const added = new Set([sym.name]);
    keys(sym).forEach((key, index) => {
      if (index > 0 && sym.seeAlso.length >= RELATED.few) return;
      for (const other of groups.get(key) ?? []) {
        if (sym.seeAlso.length >= RELATED.most) return;
        if (added.has(other.name)) continue;
        added.add(other.name);
        sym.seeAlso.push({ name: other.name, page: pageOf(other) });
      }
    });
  }
}

/** Returns the tsconfig of an entry: the setting, else the nearest one up to the root. */
function tsconfigOf(root: string, entry: ApiEntry): string | undefined {
  if (entry.tsconfig !== undefined) {
    const path = join(root, entry.tsconfig);
    if (!existsSync(path)) throw new Error(`entry '${entry.id}': no file ${entry.tsconfig}`);
    return path;
  }
  for (let dir = posix.dirname(entry.entryFile); ; dir = posix.dirname(dir)) {
    const path = join(root, dir, "tsconfig.json");
    if (existsSync(path)) return path;
    if (dir === ".") return undefined;
  }
}

/** Reads the exports of every entry, in the order of the pages. */
export function extractApi(root: string, config: ApiConfig, compiler: Compiler): ApiSymbol[] {
  const { ts } = compiler;
  const workspace = workspaceSources(root, config);
  const skipped = new Set(config.excludeSubpaths);
  const entries = config.entries.filter((entry) => !skipped.has(entry.subpath));
  if (entries.length === 0) throw new Error("the settings leave no entry to document");
  const byConfig = new Map<string | undefined, ApiEntry[]>();
  for (const entry of entries) {
    if (!existsSync(join(root, entry.entryFile))) {
      throw new Error(
        `entry '${entry.id}': no file ${entry.entryFile}. Set 'api.entries' in the config file`,
      );
    }
    const key = tsconfigOf(root, entry);
    byConfig.set(key, [...(byConfig.get(key) ?? []), entry]);
  }
  const symbols: ApiSymbol[] = [];
  const api = withCompilerPipes(() => new ts.API({ cwd: root }));
  try {
    for (const [tsconfig, group] of byConfig) {
      const own = tsconfig ? api.parseConfigFile(toPosix(tsconfig)).options : { strict: true };
      const {
        rootDir: _rootDir,
        composite: _composite,
        incremental: _incremental,
        tsBuildInfoFile: _info,
        declaration: _declaration,
        declarationMap: _map,
        emitDeclarationOnly: _only,
        ...options
      } = own as Record<string, unknown>;
      const program = api.createProgram(
        group.map((entry) => toPosix(join(root, entry.entryFile))),
        {
          module: ts.ModuleKind.ESNext,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          ...options,
          paths: {
            ...(options.paths as Record<string, string[]> | undefined),
            ...Object.fromEntries(Object.entries(workspace).map(([k, v]) => [k, [toPosix(v)]])),
          },
          noEmit: true,
          skipLibCheck: true,
        },
      );
      const reader = new Reader(ts, root, program, options.exactOptionalPropertyTypes === true);
      for (const entry of group) {
        const name =
          entry.packageName ?? readJson(join(root, entry.packageDir, "package.json"))?.name;
        if (typeof name !== "string") {
          throw new Error(`entry '${entry.id}': set 'packageName', no package.json gives a name`);
        }
        const files = barrels(join(root, entry.entryFile), workspace);
        reader.checkImports(files);
        const found = reader.read(entry, name, config);
        // An import that does not resolve in a declaring file gives the type `any` on its page.
        const sources = new Set(found.map((sym) => join(root, sym.sourceFile)));
        reader.checkImports([...sources].filter((path) => !files.includes(path)));
        symbols.push(...found);
      }
    }
  } finally {
    api.close();
  }
  symbols.sort(
    (a, b) =>
      compareNames(a.entryId, b.entryId) ||
      compareNames(a.categorySlug, b.categorySlug) ||
      compareNames(a.name, b.name),
  );
  assignFileNames(symbols);
  relate(symbols);
  return symbols;
}
