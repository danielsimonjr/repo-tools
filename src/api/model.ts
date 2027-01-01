/** The data that `repo-tools api` passes from the extractor to the page writers. */

/** The kind of a documented export. */
export type SymbolKind =
  | "class"
  | "interface"
  | "enum"
  | "type"
  | "function"
  | "namespace"
  | "const";

/** One example of a page. */
export interface Example {
  /** The `###` heading above the example. */
  section?: string;
  /** Another name for `section`. */
  title?: string;
  /** The text before the code. */
  description?: string;
  /** The code. */
  input: string;
  /** The recorded output, or null. */
  output?: string | null;
  /** False: the output is not from a run. */
  executed?: boolean;
}

/** The parts of one documentation comment. */
export interface DocParts {
  summary: string;
  details: string[];
  params: string[];
  returns: string;
  throws: string[];
  examples: Example[];
  deprecated: string;
  internal: boolean;
}

/** One public member of a class, an interface or a namespace. */
export interface Member {
  name: string;
  /** The HTML id of the member on the page. No two members of a page share one. */
  anchor: string;
  isStatic: boolean;
  /** One line for each overload. */
  signatures: string[];
  summary: string;
}

/** A link to another export. */
export interface SeeAlso {
  name: string;
  member?: string;
  /** The page of the target, relative to the Markdown folder. Absent: no such export. */
  page?: string;
  anchor?: string;
}

/** One documented export. */
export interface ApiSymbol {
  name: string;
  entryId: string;
  packageName: string;
  subpath: string;
  kind: SymbolKind;
  /** True when the export has no value at run time. */
  typeOnly: boolean;
  callForm: string;
  signatures: string[];
  members: Member[];
  doc: DocParts;
  definition: string;
  /** True when no documentation comment and no hand-written content gives a definition. */
  unverified: boolean;
  sourceFile: string;
  sourceLine: number;
  category: string;
  categorySlug: string;
  /** The file name of the page, without the suffix. */
  fileSlug: string;
  seeAlso: SeeAlso[];
  seeAlsoText?: string;
  examples: Example[];
  exampleImports?: string;
  otherImports?: string[];
  details: string[];
  surfaces?: string;
  optionalDispatch?: string;
}

/** The project facts of the page headers. */
export interface ProjectMeta {
  name: string;
  packageName: string;
  version: string;
  repository: string;
  /** The commit or branch of the source links. */
  sourceRef: string;
}

/** Returns `value` as a lower-case name of letters, digits and single `-`. */
export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}

/** The package name of a path below `node_modules`, and the path from that package. */
const LIBRARY_FILE = /^(?:.*\/)?node_modules\/(((?:@[^/]+\/)?[^/]+)\/.+)$/;

/** True when a library declares the source file, and not the repository. */
export const isLibraryFile = (sourceFile: string): boolean => LIBRARY_FILE.test(sourceFile);

/**
 * Returns the path and the address of the source of a symbol. The repository does not hold the
 * files of a library, so the address of such a source is the npm page of its package.
 */
export function sourceOf(
  sym: Pick<ApiSymbol, "sourceFile" | "sourceLine">,
  meta: ProjectMeta,
): { path: string; url: string | undefined } {
  const library = LIBRARY_FILE.exec(sym.sourceFile);
  if (library) {
    return { path: library[1] ?? "", url: `https://www.npmjs.com/package/${library[2]}` };
  }
  const url = `${meta.repository}/blob/${meta.sourceRef}/${sym.sourceFile}#L${sym.sourceLine}`;
  return { path: sym.sourceFile, url: meta.repository ? url : undefined };
}

/** Returns the page of a symbol, relative to the Markdown folder. */
export function pageOf(sym: Pick<ApiSymbol, "entryId" | "categorySlug" | "fileSlug">): string {
  return `${sym.entryId}/${sym.categorySlug}/${sym.fileSlug}.md`;
}
