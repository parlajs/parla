import path from 'node:path';

export const inside = (folder: string, file: string): boolean =>
  !path.relative(folder, file).startsWith('..');

/** Whether a folder a loader reaches may hold a namespace's module: one holds the other. */
export function reachesNamespaces(
  folder: string,
  { file, root, outDir }: { file: string; root: string; outDir: string },
): boolean {
  if (folder === '') {
    return true;
  }
  // Root-relative, as Vite reads a glob's leading `/`.
  const dir = folder.startsWith('/')
    ? path.join(root, folder)
    : path.resolve(path.dirname(file), folder);
  const namespaces = path.join(outDir, 'namespaces');
  return inside(dir, namespaces) || inside(namespaces, dir);
}
