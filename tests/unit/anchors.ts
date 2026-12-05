/**
 * Test helper: finds the dead in-file anchors of a Markdown document.
 *
 * A link such as `[Title](#slug)` is dead when the document holds no heading and no HTML id with
 * that slug. A heading gets the slug of GitHub: the text in lower case, with each character that is
 * not a letter, a digit, a space, a hyphen or an underscore removed, and each space turned into a
 * hyphen. A second heading with the same slug gets the suffix `-1`, a third `-2`. A fenced code
 * block holds no link and no heading.
 */

/** The text of a heading as a reader sees it: no link syntax, no code ticks, no HTML tags. */
function plainHeading(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/[`*]/g, "")
    .trim();
}

/** The slug that GitHub gives to a heading, before it adds a suffix for a repeated slug. */
export function slugOfHeading(text: string): string {
  return plainHeading(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-");
}

/** The lines of a document that are outside every fenced code block. */
function proseLines(markdown: string): string[] {
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of markdown.split(/\r\n|\r|\n/)) {
    const mark = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (mark !== undefined) {
      if (fence === undefined) fence = mark.charAt(0);
      else if (mark.charAt(0) === fence) fence = undefined;
      continue;
    }
    if (fence === undefined) lines.push(line);
  }
  return lines;
}

/** Every anchor that a document defines: the heading slugs and the HTML ids. */
export function definedAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  for (const line of proseLines(markdown)) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const slug = slugOfHeading(heading[1] as string);
      const count = seen.get(slug) ?? 0;
      seen.set(slug, count + 1);
      anchors.add(count === 0 ? slug : `${slug}-${count}`);
    }
    for (const id of line.matchAll(/<a\s[^>]*?(?:id|name)="([^"]+)"/g))
      anchors.add(id[1] as string);
  }
  return anchors;
}

/** The target of each link of the form `](#target)`, in document order. */
export function anchorLinks(markdown: string): string[] {
  const links: string[] = [];
  for (const line of proseLines(markdown)) {
    for (const link of line.matchAll(/\]\(#([^)\s]*)\)/g)) links.push(link[1] as string);
  }
  return links;
}

/** The targets of the links that no heading and no id of the document answers. */
export function deadAnchors(markdown: string): string[] {
  const defined = definedAnchors(markdown);
  return anchorLinks(markdown).filter((target) => !defined.has(target));
}
