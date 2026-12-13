import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

/** A framework's compiler, an optional peer: imported where it is used, as an app installs it. */
export const importPeer = async (specifier: string): Promise<unknown> => import(specifier);

/** Whether Astro's compiler counts offsets in UTF-16 units, as JavaScript does: from 0.4, Astro 7.3's. */
export function countsUtf16(version: string): boolean {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  return major > 0 || minor >= 4;
}

/** Astro's compiler, which `astro` depends on: an app installs `astro`, not it. */
export async function importAstroCompiler(): Promise<unknown> {
  const astro = createRequire(import.meta.url).resolve('astro/package.json');
  const require = createRequire(astro);
  const { version } = require('@astrojs/compiler-rs/package.json') as { version: string };
  if (!countsUtf16(version)) {
    throw new Error(`@astrojs/compiler-rs ${version} counts offsets in bytes`);
  }
  return importPeer(pathToFileURL(require.resolve('@astrojs/compiler-rs')).href);
}
