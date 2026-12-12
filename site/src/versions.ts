/**
 * @file Versions an app needs, read from the manifests: the docs never write one down.
 * Node imports this module too, through `markdown.ts`.
 */

import root from '../../package.json' with { type: 'json' };
import compiler from '../../packages/compiler/package.json' with { type: 'json' };
import react from '../../packages/react/package.json' with { type: 'json' };
import solid from '../../packages/solid/package.json' with { type: 'json' };
import svelte from '../../packages/svelte/package.json' with { type: 'json' };
import vue from '../../packages/vue/package.json' with { type: 'json' };

/** A range's floor, without trailing zeros: `^19.0.0` is 19, `^22.18 || ^24` is 22.18. */
function floor(range: string): string {
  const [first = ''] = range.split('||');
  return first
    .trim()
    .replace(/^[\^~>=v\s]+/, '')
    .replace(/(?:\.0)+$/, '');
}

// The oldest TypeScript lib-check runs, installed as `typescript-<floor>`
const typescript = Object.keys(root.devDependencies)
  .find((name) => name.startsWith('typescript-'))
  ?.slice('typescript-'.length);

const VERSIONS = {
  node: `Node ${floor(compiler.engines.node)}`,
  react: `React ${floor(react.peerDependencies.react)}`,
  solid: `Solid ${floor(solid.peerDependencies['solid-js'])}`,
  svelte: `Svelte ${floor(svelte.peerDependencies.svelte)}`,
  typescript: `TypeScript ${typescript ?? ''}`,
  vue: `Vue ${floor(vue.peerDependencies.vue)}`,
} as const;

type Requirement = keyof typeof VERSIONS;

/** What `<Version of="react" />` shows: `React 19`. */
export function version(of: string): string {
  if (!(of in VERSIONS)) {
    throw new Error(`<Version of="${of}" />: one of ${Object.keys(VERSIONS).join(', ')}`);
  }
  return VERSIONS[of as Requirement];
}

/** A line's `<Version of="…" />` tags as text, for the Markdown pages. */
export const withVersions = (line: string): string =>
  line.replaceAll(/<Version of="(?<of>[^"]*)" \/>/g, (...[, of = '']: Array<string>) =>
    version(of),
  );
