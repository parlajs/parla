import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../../..', import.meta.url));

// By path: a fixture under `.tmp/` resolves no workspace package by name.
const source = (format: string): string =>
  pathToFileURL(path.join(repo, `packages/format-${format}/src/index.ts`)).href;

/** Imports `icu` and `mf2` into a fixture's `parla.config.ts`. */
export const FORMATS = `import { icu } from '${source('icu')}';
import { mf2 } from '${source('mf2')}';
`;

/** A `parla.config.ts` exporting `config`, each namespace's `format` naming `icu` or `mf2`. */
export const configModule = (config: object): string =>
  `${FORMATS}const config = ${JSON.stringify(config)};
for (const ns of Object.values(config.namespaces ?? {})) {
  if (typeof ns === 'object') ns.format = { icu, mf2 }[ns.format] ?? ns.format;
}
export default config;
`;

/** A config that makes a namespace of each `locales/{locale}/{namespace}.json`. */
export const fromPatternModule = (locales: ReadonlyArray<string>): string =>
  `import { fromPattern } from '${pathToFileURL(path.join(repo, 'packages/compiler/src/index.ts')).href}';
${FORMATS}export default {
  locales: ${JSON.stringify(locales)},
  namespaces: fromPattern('locales/{locale}/{namespace}.json', icu),
};
`;
