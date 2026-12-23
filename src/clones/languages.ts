/**
 * The language table of `repo-tools clones` (design section 17.10). One table maps a file extension
 * to the reader of a language: the files to select, the grammar, the text to parse and the units.
 * The command holds no branch for a language. A new language is a new entry.
 */

import type { Node } from "web-tree-sitter";
import { sanitise } from "../docs/typescript.ts";
import {
  CPP_SUFFIXES,
  candidateFiles,
  type DiscoveredFile,
  type Language,
  RUST_SUFFIXES,
  SOURCE_SUFFIXES,
  suffixOf,
} from "../map/discovery.ts";
import { type GrammarName, grammarFor } from "../map/grammars.ts";
import { CPP_LANGUAGE, cppDeclarations, cppUnitsOf } from "./cpp.ts";
import { prepareCpp } from "./cpp-text.ts";
import { outOfLineTestModules, RUST_LANGUAGE, rustUnitsOf } from "./rust.ts";
import { type Declaration, type ReadOptions, type Unit, unitsOf } from "./units.ts";

/** The reader of one language. */
export interface CloneLanguage {
  /** The id that a unit carries in `Unit.language`. */
  name: string;
  /** The names that the messages use, for example `TypeScript` and `JavaScript`. */
  names: readonly string[];
  /** The suffixes of the files of this language, with the dot. */
  suffixes: ReadonlySet<string>;
  /** The language of the census of `repo-tools map` that lists the files. */
  census: Language;
  /** True for a file that is in the census but that the command never reads. */
  skips(path: string): boolean;
  /** The files that `src: auto` reads, from the census files `found` of this language. */
  autoFiles(root: string, found: readonly DiscoveredFile[]): string[];
  /** The grammar of a file. */
  grammar(path: string): GrammarName;
  /** The text to parse. The rewrite keeps the length, so positions hold. */
  prepare(source: string, options: ReadOptions): string;
  /** The units of a parsed file, in document order. */
  units(root: Node, source: string, file: string, minNodes: number, options: ReadOptions): Unit[];
  /** The files that this file declares as test code, or nothing. */
  testFiles?(root: Node, file: string): string[];
  /** The places that declare a function and define nothing: a declaration is no use of a name. */
  declared?(root: Node): Declaration[];
}

/** The files of the `src` area: the rule of the census. */
const srcArea = (found: readonly DiscoveredFile[]): string[] =>
  found.filter((f) => f.area === "src").map((f) => f.path);

/**
 * The files of the `src` area that lie in the `src` folder of a crate. A crate is a folder with a
 * `Cargo.toml`. A crate in a test, tool or example folder is not in the `src` area, so its files are
 * not read. A repository with no `Cargo.toml` reads the files of the `src` area.
 */
function crateSources(root: string, found: readonly DiscoveredFile[]): string[] {
  const manifests = candidateFiles(root, new Set([".toml"]), new Set());
  const crates = manifests.filter((p) => p.at(-1) === "Cargo.toml").map((p) => p.slice(0, -1));
  const inArea = srcArea(found);
  if (crates.length === 0) return inArea;
  const prefixes = crates.map((dir) => [...dir, "src", ""].join("/"));
  return inArea.filter((path) => prefixes.some((p) => path.startsWith(p)));
}

/** Every language that the command reads, by id. */
export const LANGUAGES: Readonly<Record<string, CloneLanguage>> = {
  typescript: {
    name: "typescript",
    names: ["TypeScript", "JavaScript"],
    suffixes: SOURCE_SUFFIXES,
    census: "typescript",
    skips: (path) => path.endsWith(".d.ts"),
    autoFiles: (_root, found) => srcArea(found),
    grammar: grammarFor,
    prepare: sanitise,
    units: unitsOf,
  },
  rust: {
    name: RUST_LANGUAGE,
    names: ["Rust"],
    suffixes: RUST_SUFFIXES,
    census: "rust",
    skips: () => false,
    autoFiles: crateSources,
    grammar: () => "rust",
    prepare: (source) => source,
    units: rustUnitsOf,
    testFiles: outOfLineTestModules,
  },
  cpp: {
    name: CPP_LANGUAGE,
    names: ["C", "C++"],
    suffixes: CPP_SUFFIXES,
    census: "cpp",
    skips: () => false,
    autoFiles: (_root, found) => srcArea(found),
    grammar: (path) => (path.endsWith(".c") ? "c" : "cpp"),
    prepare: (source, options) => prepareCpp(source, options.macros),
    units: cppUnitsOf,
    declared: cppDeclarations,
  },
};

/** The suffix of each language, to its reader. */
const BY_SUFFIX: ReadonlyMap<string, CloneLanguage> = new Map(
  Object.values(LANGUAGES).flatMap((language) =>
    [...language.suffixes].map((suffix): [string, CloneLanguage] => [suffix, language]),
  ),
);

/** The reader of the language of `path`, chosen by its extension, or undefined. */
export function languageOfPath(path: string): CloneLanguage | undefined {
  return BY_SUFFIX.get(suffixOf(path.slice(path.lastIndexOf("/") + 1)));
}

/** The names of every language, for a message: `TypeScript, JavaScript, Rust, C or C++`. */
export function languageNames(): string {
  const names = Object.values(LANGUAGES).flatMap((language) => language.names);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}
