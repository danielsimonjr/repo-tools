/** Splits the text and the tags of a documentation comment into the parts of a page. */
import type { DocParts, Example } from "./model.ts";

const LINK = /\{@link(?:code|plain)?\s+([^\s|}]+)(?:\s*\|\s*|\s+)?([^}]*)\}/g;

/** Replaces each inline `{@link target label}` with its label, or with the target as code. */
export function plainLinks(text: string): string {
  return text.replace(
    LINK,
    (_all, target: string, label: string) => label.trim() || `\`${target}\``,
  );
}

const joinLines = (text: string): string => text.replace(/\s*\r?\n\s*/g, " ").trim();

/** Splits `text` into paragraphs. Each item of a list is a paragraph that starts with `- `. */
export function paragraphs(text: string): string[] {
  const out: string[] = [];
  for (const block of plainLinks(text).split(/\r?\n[ \t]*\r?\n/)) {
    for (const part of block.split(/\r?\n(?=[ \t]*[-*][ \t]+\S)/)) {
      const line = joinLines(part).replace(/^\*\s+/, "- ");
      if (line) out.push(line);
    }
  }
  return out;
}

/** Reads one `@example` tag: a caption, a text before the code, and the code of each fence. */
export function parseExample(raw: string): Example[] {
  const text = raw.replaceAll("\r\n", "\n").trim();
  const captioned = /^<caption>([\s\S]*?)<\/caption>\s*/.exec(text);
  const title = captioned ? { title: joinLines(captioned[1] ?? "") } : {};
  const body = captioned ? text.slice(captioned[0].length) : text;
  const out: Example[] = [];
  let last = 0;
  for (const m of body.matchAll(/^(`{3,})[^\n`]*\n([\s\S]*?)\n?^\1`*[ \t]*$/gm)) {
    const before = joinLines(plainLinks(body.slice(last, m.index)));
    last = m.index + m[0].length;
    const input = (m[2] ?? "").trim();
    if (!input) continue;
    out.push({
      ...title,
      ...(before ? { description: before } : {}),
      input,
      output: null,
      executed: false,
    });
  }
  if (out.length === 0 && body.trim()) {
    out.push({ ...title, input: body.trim(), output: null, executed: false });
  }
  return out;
}

/** Splits a comment with the text `comment` and the tags `tags`. */
export function docParts(
  comment: string,
  tags: ReadonlyArray<{ name: string; text?: string | undefined }>,
): DocParts {
  const [summary = "", ...details] = paragraphs(comment);
  const doc: DocParts = {
    summary: summary.replace(/^- /, ""),
    details,
    params: [],
    returns: "",
    throws: [],
    examples: [],
    deprecated: "",
    internal: false,
  };
  for (const tag of tags) {
    const raw = (tag.text ?? "").trim();
    const text = joinLines(plainLinks(raw));
    if (tag.name === "internal") doc.internal = true;
    else if (tag.name === "deprecated") doc.deprecated = text || "Deprecated.";
    else if (!text) continue;
    else if (tag.name === "param") doc.params.push(text);
    else if (tag.name === "returns" || tag.name === "return") doc.returns = text;
    else if (tag.name === "throws" || tag.name === "exception") {
      doc.throws.push(text.replace(/^\{([^{}]*)\}/, "$1"));
    } else if (tag.name === "remarks") doc.details.push(...paragraphs(raw));
    else if (tag.name === "example") doc.examples.push(...parseExample(raw));
  }
  return doc;
}
