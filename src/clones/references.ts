/**
 * The report of unreferenced public functions (design section 17.11): the exported units whose name
 * occurs once in the text of the repository. The single occurrence is the declaration.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { candidateFiles } from "../map/discovery.ts";
import type { Unit } from "./units.ts";

/** The result of the word search. */
export interface Unreferenced {
  /** The ids of the candidate units, in unit order. */
  candidates: number[];
  /** The files that the search did not read, because they are larger than the limit. */
  notSearched: number;
}

/** The part of a file that the search looks at to tell binary from text. */
const SNIFF_BYTES = 8000;

/** A name: letters, digits and the underscore, not starting with a digit. */
const WORD = /[A-Za-z_][A-Za-z0-9_]*/g;

/** The text of the file at `path`, or null for a binary file. `size` comes from the same handle. */
function textOf(path: string, maxBytes: number): string | null | undefined {
  const fd = openSync(path, "r");
  try {
    const size = fstatSync(fd).size;
    if (size > maxBytes) return undefined;
    const buffer = Buffer.alloc(size);
    readSync(fd, buffer, 0, size, 0);
    return buffer.subarray(0, SNIFF_BYTES).includes(0) ? null : buffer.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

/**
 * The exported units whose name occurs at most once in the repository. The search reads every file
 * that the census of files lists (the tracked files in a git work tree, every file of a walk
 * otherwise), except the folders that no walk enters. A word is a run of letters, digits and
 * underscores. The search is a hint: a name that a comment or a string holds also counts as a place.
 * The folder `skipFolder` (the output folder of the run, relative to the root) is not searched, because
 * the files of an earlier run name every unit. `declared` counts, for each name, the places that
 * declare a function and define nothing (a prototype in a header): such a place is no use of the name.
 */
export function unreferenced(
  root: string,
  units: readonly Unit[],
  maxBytes: number,
  skipFolder: string | null,
  declared: ReadonlyMap<string, number> = new Map(),
): Unreferenced {
  const wanted = new Set(units.filter((u) => u.exported).map((u) => u.name));
  const counts = new Map<string, number>();
  let notSearched = 0;
  const skipped = skipFolder === null ? null : `${skipFolder}/`;
  for (const parts of candidateFiles(root, null)) {
    if (skipped !== null && parts.join("/").startsWith(skipped)) continue;
    let text: string | null | undefined;
    try {
      text = textOf(join(root, ...parts), maxBytes);
    } catch {
      continue;
    }
    if (text === undefined) notSearched++;
    if (!text) continue;
    for (const [word] of text.matchAll(WORD)) {
      if (wanted.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  const candidates: number[] = [];
  units.forEach((unit, id) => {
    const places = (counts.get(unit.name) ?? 0) - (declared.get(unit.name) ?? 0);
    if (unit.exported && places <= 1) candidates.push(id);
  });
  return { candidates, notSearched };
}
