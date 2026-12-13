import type { TemplateParts } from '../view.ts';

import { astroParser } from './astro.ts';
import type { Framework } from './missing.ts';
import { svelteParser } from './svelte.ts';
import { vueParser } from './vue.ts';

export type TemplateParser = (text: string) => TemplateParts;

const PARSERS: Record<Framework, () => Promise<TemplateParser>> = {
  astro: astroParser,
  svelte: svelteParser,
  vue: vueParser,
};

const loaded = new Map<Framework, Promise<TemplateParser | undefined>>();

async function load(framework: Framework): Promise<TemplateParser | undefined> {
  try {
    return await PARSERS[framework]();
  } catch {
    return undefined;
  }
}

/** A framework's parser, imported once per process; undefined when the app has not installed it. */
export async function parserOf(framework: Framework): Promise<TemplateParser | undefined> {
  let parser = loaded.get(framework);
  if (!parser) {
    parser = load(framework);
    loaded.set(framework, parser);
  }
  return parser;
}
