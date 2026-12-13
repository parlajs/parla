import type { Dirent } from 'node:fs';
import { glob, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

const pathOf = (entry: Dirent): string => path.join(entry.parentPath, entry.name);

/** Whether a root-relative file matches one of `globs`. */
const matches = (file: string, globs: ReadonlyArray<string>): boolean =>
  globs.some((pattern) => path.matchesGlob(file, pattern));

/** The links `glob` passes walking `include`: it follows none, and reports none as a file. */
async function linksOf(include: ReadonlyArray<string>, root: string): Promise<Array<string>> {
  const links: Array<string> = [];
  const exclude = (entry: Dirent): boolean => {
    if (entry.isSymbolicLink()) {
      links.push(pathOf(entry));
    }
    return entry.name === 'node_modules';
  };
  for await (const _ of glob(include, { cwd: root, exclude, withFileTypes: true })) {
    // Only `exclude` sees every entry.
  }
  return links;
}

/** The files `usage` lists, absolute, through symbolic links to files and folders. */
export async function sourceFiles(
  { include, exclude }: { include: ReadonlyArray<string>; exclude: ReadonlyArray<string> },
  root: string,
): Promise<Array<string>> {
  const excluded = ['**/node_modules/**', ...exclude];
  const files: Array<string> = [];
  for await (const entry of glob(include, { cwd: root, exclude: excluded, withFileTypes: true })) {
    if (entry.isFile()) {
      files.push(pathOf(entry));
    }
  }
  const listed = (file: string): boolean => {
    const relative = path.relative(root, file);
    return matches(relative, include) && !matches(relative, excluded);
  };
  // Each link, and what a linked folder holds; a folder is walked once, so a link to its parent ends.
  const queue = await linksOf(include, root);
  const walked = new Set([await realpath(root)]);
  for (const link of queue) {
    // oxlint-disable-next-line no-await-in-loop -- what a link reaches decides what is walked next
    const stats = await stat(link).catch(() => null);
    // oxlint-disable-next-line no-await-in-loop -- as above
    const real = stats?.isDirectory() ? await realpath(link) : '';
    if (stats?.isFile() && listed(link)) {
      files.push(link);
    } else if (real && !walked.has(real) && path.basename(link) !== 'node_modules') {
      walked.add(real);
      // oxlint-disable-next-line no-await-in-loop -- as above
      for (const entry of await readdir(link, { withFileTypes: true })) {
        if (!entry.isFile()) {
          queue.push(pathOf(entry));
        } else if (listed(pathOf(entry))) {
          files.push(pathOf(entry));
        }
      }
    }
  }
  return [...new Set(files)];
}
