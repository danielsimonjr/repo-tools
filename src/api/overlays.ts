/**
 * Reads the hand-written content of a page: `<contentDir>/<entry id>/<name>.json` or `.md`
 * (design section 18.5). The content replaces parts of the generated page and survives each run.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { type ApiSymbol, type Example, pageOf, type SeeAlso, slugify } from "./model.ts";

/** A reference to another export in the hand-written content. */
interface OverlayRef {
  name: string;
  entry?: string;
  member?: string;
}

/** The content of one file. Each key is optional. */
export interface Overlay {
  definition?: string;
  unverified?: boolean;
  usage?: string;
  otherImports?: string[];
  details?: string[];
  members?: Record<string, string>;
  exampleImports?: string;
  examples?: Example[];
  seeAlsoText?: string;
  seeAlso?: Array<string | OverlayRef>;
  surfaces?: string;
  optionalDispatch?: string;
}

const isString = (value: unknown): boolean => typeof value === "string";
const isStrings = (value: unknown): boolean => Array.isArray(value) && value.every(isString);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const KEYS: Record<keyof Overlay, (value: unknown) => boolean> = {
  definition: isString,
  unverified: (value) => typeof value === "boolean",
  usage: isString,
  otherImports: isStrings,
  details: isStrings,
  members: (value) => isObject(value) && Object.values(value).every(isString),
  exampleImports: isString,
  examples: (value) =>
    Array.isArray(value) && value.every((item) => isObject(item) && isString(item.input)),
  seeAlsoText: isString,
  seeAlso: (value) =>
    Array.isArray(value) &&
    value.every((item) => isString(item) || (isObject(item) && isString(item.name))),
  surfaces: isString,
  optionalDispatch: isString,
};

/** Parses a JSON file of content. Throws on an unknown key or a value of the wrong kind. */
export function parseJsonOverlay(text: string, label: string): Overlay {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${label}: the file is not valid JSON`);
  }
  if (!isObject(value)) throw new Error(`${label}: the file must hold a JSON object`);
  for (const [key, item] of Object.entries(value)) {
    const check = Object.hasOwn(KEYS, key) ? KEYS[key as keyof Overlay] : undefined;
    if (!check) throw new Error(`${label}: unknown key '${key}'`);
    if (!check(item)) throw new Error(`${label}: the value of '${key}' has the wrong type`);
  }
  return value as Overlay;
}

const FENCE = /^(`{3,})(\w*)[^\n]*\n([\s\S]*?)\n?^\1`*[ \t]*$/m;

/** Returns the code of the first fence in `text`, or `text` without one pair of backticks. */
function codeOf(text: string): string {
  return FENCE.exec(text)?.[3]?.trim() ?? text.replace(/^`+|`+$/g, "").trim();
}

/** Splits `text` at each heading of `level`, and not at a `#` line in a fence. */
function sections(text: string, level: number): Array<{ heading: string; body: string }> {
  const start = `${"#".repeat(level)} `;
  const out = [{ heading: "", body: "" }];
  let fence = "";
  for (const line of text.split("\n")) {
    const mark = /^(`{3,})/.exec(line)?.[1] ?? "";
    if (fence) {
      if (mark.length >= fence.length) fence = "";
    } else if (mark) {
      fence = mark;
    } else if (line.startsWith(start)) {
      out.push({ heading: line.slice(start.length).trim(), body: "" });
      continue;
    }
    const last = out.at(-1);
    if (last) last.body += `${line}\n`;
  }
  return out.map(({ heading, body }) => ({ heading, body: body.trim() }));
}

function markdownExamples(body: string, overlay: Overlay): Example[] {
  const out: Example[] = [];
  for (const { heading, body: part } of sections(body, 3)) {
    let rest = part;
    let text = "";
    for (let m = FENCE.exec(rest); m; m = FENCE.exec(rest)) {
      text = rest.slice(0, m.index).trim();
      rest = rest.slice(m.index + m[0].length);
      const code = (m[3] ?? "").trim();
      const last = out.at(-1);
      if (/^additional imports/i.test(text) && !overlay.exampleImports) {
        overlay.exampleImports = code;
      } else if (/^(text|output)?$/.test(m[2] ?? "") && !text && last && last.output === null) {
        last.output = code;
        last.executed = true;
      } else {
        out.push({
          ...(heading ? { section: heading } : {}),
          ...(text ? { description: text } : {}),
          input: code,
          output: null,
          executed: false,
        });
      }
    }
  }
  return out;
}

/** Parses a Markdown file of content. Each `##` heading names one part of the page. */
export function parseMarkdownOverlay(raw: string, label: string): Overlay {
  const out: Overlay = {};
  for (const { heading, body } of sections(raw.replaceAll("\r\n", "\n"), 2)) {
    if (!heading || !body) continue;
    const lines = body.split("\n").map((line) => line.trim());
    const items = lines.filter(Boolean);
    switch (heading.toLowerCase()) {
      case "definition":
        out.definition = body;
        break;
      case "usage":
        out.usage = codeOf(body);
        break;
      case "other imports":
        out.otherImports = codeOf(body).split("\n").filter(Boolean);
        break;
      case "details":
        out.details = items.every((line) => /^[-*]\s+/.test(line))
          ? items.map((line) => line.replace(/^[-*]\s+/, ""))
          : body.split(/\n\s*\n/).map((part) => part.replace(/\s*\n\s*/g, " ").trim());
        break;
      case "examples":
        out.examples = markdownExamples(body, out);
        break;
      case "see also":
        out.seeAlso = items.map((line) => {
          const [name = "", member] = line.replace(/^[-*]\s*/, "").split("#");
          return { name: name.trim(), ...(member ? { member: member.trim() } : {}) };
        });
        break;
      default:
        throw new Error(`${label}: unknown heading '## ${heading}'`);
    }
  }
  return out;
}

/** Returns the export `name` of the entry, else the first export with that name. */
function findExport(
  all: readonly ApiSymbol[],
  name: string,
  entryId: string,
): ApiSymbol | undefined {
  const named = all.filter((s) => s.name === name);
  return named.find((s) => s.entryId === entryId) ?? named[0];
}

/**
 * Gives each link `(<export>.md)` the path of the page of that export. The author does not know the
 * category folder. A link to another file stays as it is.
 */
function withLinks(text: string, from: ApiSymbol, all: readonly ApiSymbol[]): string {
  return text.replace(/\]\(([\w$]+)\.md(#[^)\s]*)?\)/g, (link, name: string, anchor = "") => {
    const target = findExport(all, name, from.entryId);
    if (!target) return link;
    return `](${posix.relative(posix.dirname(pageOf(from)), pageOf(target))}${anchor})`;
  });
}

function resolveRef(ref: string | OverlayRef, from: ApiSymbol, all: readonly ApiSymbol[]): SeeAlso {
  const { name, entry, member } = typeof ref === "string" ? { name: ref } : ref;
  const target = findExport(all, name, entry ?? from.entryId);
  const base = { name, ...(member ? { member } : {}) };
  if (!target) return base;
  if (!member) return { ...base, page: pageOf(target) };
  const found = target.members.find((m) => m.name === member);
  return { ...base, page: pageOf(target), anchor: found?.anchor ?? `member-${slugify(member)}` };
}

/** Puts the content `overlay` on the symbol `sym`. */
export function applyOverlay(sym: ApiSymbol, overlay: Overlay, all: readonly ApiSymbol[]): void {
  const text = (value: string | undefined): string | undefined => value?.trim() || undefined;
  const linked = (value: string | undefined): string | undefined => {
    const trimmed = text(value);
    return trimmed && withLinks(trimmed, sym, all);
  };
  const definition = linked(overlay.definition);
  if (definition) {
    sym.definition = definition;
    sym.unverified = false;
  }
  if (overlay.unverified !== undefined) sym.unverified = overlay.unverified || !sym.definition;
  sym.callForm = text(overlay.usage) ?? sym.callForm;
  sym.otherImports = overlay.otherImports ?? sym.otherImports;
  sym.details = overlay.details?.map((item) => withLinks(item, sym, all)) ?? sym.details;
  sym.exampleImports = text(overlay.exampleImports);
  sym.examples =
    overlay.examples?.map((example) =>
      example.description
        ? { ...example, description: withLinks(example.description, sym, all) }
        : example,
    ) ?? sym.examples;
  sym.seeAlsoText = linked(overlay.seeAlsoText);
  sym.surfaces = text(overlay.surfaces);
  sym.optionalDispatch = text(overlay.optionalDispatch);
  for (const member of sym.members) {
    const key = member.isStatic ? `static ${member.name}` : member.name;
    member.summary =
      linked(overlay.members?.[key] ?? overlay.members?.[member.name]) ?? member.summary;
  }
  if (overlay.seeAlso) sym.seeAlso = overlay.seeAlso.map((ref) => resolveRef(ref, sym, all));
}

/** The result of `applyOverlays`. */
export interface OverlayResult {
  /** The number of symbols with hand-written content. */
  used: number;
  /** The content files that match no export, relative to the content folder. */
  orphans: string[];
}

/**
 * Reads each content file below `contentDir` and puts it on its symbol. A folder that is not one
 * of `entryIds` is an orphan.
 */
export function applyOverlays(
  contentDir: string,
  symbols: readonly ApiSymbol[],
  entryIds: readonly string[],
): OverlayResult {
  const result: OverlayResult = { used: 0, orphans: [] };
  if (!existsSync(contentDir)) return result;
  for (const item of readdirSync(contentDir, { withFileTypes: true })) {
    if (item.isDirectory() && !entryIds.includes(item.name)) result.orphans.push(`${item.name}/`);
  }
  for (const entryId of new Set(symbols.map((s) => s.entryId))) {
    const dir = join(contentDir, entryId);
    if (!existsSync(dir)) continue;
    const own = symbols.filter((s) => s.entryId === entryId);
    const done = new Set<ApiSymbol>();
    // JSON comes before Markdown, so a symbol with both files takes the JSON file.
    for (const suffix of [".json", ".md"]) {
      for (const file of readdirSync(dir)
        .filter((name) => name.endsWith(suffix))
        .sort()) {
        const stem = file.slice(0, -suffix.length);
        if (suffix === ".md" && stem.toLowerCase() === "readme") continue;
        const label = `${entryId}/${file}`;
        const targets = own.filter((s) => s.fileSlug === stem);
        const sym = targets[0] ?? own.find((s) => s.name === stem);
        if (!sym || done.has(sym)) {
          result.orphans.push(label);
          continue;
        }
        done.add(sym);
        const raw = readFileSync(join(dir, file), "utf8");
        const parse = suffix === ".json" ? parseJsonOverlay : parseMarkdownOverlay;
        applyOverlay(sym, parse(raw, label), symbols);
        result.used++;
      }
    }
  }
  return result;
}
