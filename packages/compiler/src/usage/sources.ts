import { readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

// A segment past which a glob matches more than one name; an extglob is one of `!+@` before `(`.
const MAGIC = /[*?[\]{}]|[!+@]\(/;
const ALL_BELOW = /[\\/]\*\*$/;

interface Walk {
  /** Absolute globs. */
  readonly include: ReadonlyArray<string>;
  readonly exclude: ReadonlyArray<string>;
  readonly files: Set<string>;
  /** The real paths of the folder being walked and its ancestors. */
  readonly chain: Array<string>;
}

// Of the Node versions the compiler takes, only 24.0 warns that `matchesGlob` is experimental.
const matches = (file: string, globs: ReadonlyArray<string>): boolean =>
  globs.some((glob) => path.matchesGlob(file, glob));

/** Whether `exclude` leaves a folder out: by name, as `src/gen`, or by all it holds, as `src/gen/**`. */
const excluded = (dir: string, exclude: ReadonlyArray<string>): boolean =>
  path.basename(dir) === 'node_modules' ||
  exclude.some(
    (glob) =>
      path.matchesGlob(dir, glob) ||
      (ALL_BELOW.test(glob) && path.matchesGlob(dir, glob.slice(0, -3))),
  );

/** The folder or file a glob's matches all lie in: its segments before the first wildcard. */
function baseOf(glob: string): string {
  const { root } = path.parse(glob);
  const segments = glob.slice(root.length).split(path.sep);
  const wild = segments.findIndex((segment) => MAGIC.test(segment));
  return path.join(root, ...(wild === -1 ? segments : segments.slice(0, wild)));
}

/** Adds what `walk.include` lists in `dir`, through links, and in the folders below it. */
async function walkFolder(dir: string, walk: Walk): Promise<void> {
  if (excluded(dir, walk.exclude)) {
    return;
  }
  const real = await realpath(dir);
  // A link to an ancestor would loop; one to a folder walked elsewhere is walked again by its path.
  if (walk.chain.includes(real)) {
    return;
  }
  // An unreadable folder holds nothing the scan could read.
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  walk.chain.push(real);
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    // oxlint-disable-next-line no-await-in-loop -- one at a time: a large tree at once would run out of handles
    const stats = entry.isSymbolicLink() ? await stat(file).catch(() => null) : entry;
    if (stats?.isDirectory()) {
      // oxlint-disable-next-line no-await-in-loop -- as above
      await walkFolder(file, walk);
    } else if (stats?.isFile() && matches(file, walk.include) && !matches(file, walk.exclude)) {
      walk.files.add(file);
    }
  }
  walk.chain.pop();
}

/** The files `usage` lists, absolute, through symbolic links to files and folders. */
export async function sourceFiles(
  { include, exclude }: { include: ReadonlyArray<string>; exclude: ReadonlyArray<string> },
  root: string,
): Promise<Array<string>> {
  // Absolute, so `./src`, `../lib` and, on Windows, `src\*.ts` match as written.
  const walk: Walk = {
    include: include.map((glob) => path.resolve(root, glob)),
    exclude: exclude.map((glob) => path.resolve(root, glob)),
    files: new Set(),
    chain: [],
  };
  const bases = [...new Set(walk.include.map((glob) => baseOf(glob)))].toSorted();
  // A base inside another is walked with it.
  const outer = bases.filter(
    (base, i) => !bases.slice(0, i).some((other) => base.startsWith(other + path.sep)),
  );
  for (const base of outer) {
    // oxlint-disable-next-line no-await-in-loop -- one tree at a time
    const stats = await stat(base).catch(() => null);
    if (stats?.isDirectory()) {
      // oxlint-disable-next-line no-await-in-loop -- as above
      await walkFolder(base, walk);
    } else if (stats?.isFile() && !matches(base, walk.exclude)) {
      walk.files.add(base);
    }
  }
  return [...walk.files];
}
