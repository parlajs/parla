import { parserOf } from './parsers/load.ts';
import type { Framework } from './parsers/missing.ts';
import { templateParts } from './templates.ts';
import { scriptView } from './view.ts';
import type { ScriptView, TemplateParts } from './view.ts';

const FRAMEWORK = /\.(?<framework>vue|svelte|astro)$/;

/** The framework whose template a file holds, by its extension. */
export const frameworkOf = (path: string): Framework | undefined =>
  FRAMEWORK.exec(path)?.groups?.['framework'] as Framework | undefined;

// What a file whose parser gave up holds: nothing it can place, so what it names counts as read.
const UNREAD: TemplateParts = { scripts: [], expressions: [], partial: true, jsx: false };

/** A file's parts, by its framework's parser, or by the scan's own tokenizer until one reads it. */
async function partsOf(
  file: { path: string; text: string },
  framework: Framework,
): Promise<TemplateParts | undefined> {
  if (framework !== 'svelte') {
    return templateParts(file.path, file.text);
  }
  const parse = await parserOf(framework);
  if (!parse) {
    return undefined;
  }
  try {
    return parse(file.text);
  } catch (error) {
    // The stack's end, which the caller reads as a file nested too deeply.
    if (error instanceof RangeError) {
      throw error;
    }
    return UNREAD;
  }
}

// The last file's view: x18n reads a file's usages, then its frozen reads.
let last: { path: string; text: string; view: ScriptView | { missing: Framework } } | undefined;

/** A template file read as one script, or the framework whose compiler the app has not installed. */
export async function templateView(
  file: { path: string; text: string },
  framework: Framework,
): Promise<ScriptView | { missing: Framework }> {
  if (last?.path === file.path && last.text === file.text) {
    return last.view;
  }
  const parts = await partsOf(file, framework);
  const view = parts ? scriptView(file, parts) : { missing: framework };
  last = { ...file, view };
  return view;
}
