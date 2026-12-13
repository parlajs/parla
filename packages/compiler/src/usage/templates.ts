import { blocksOf } from './blocks.ts';
import { braceExpressions } from './braces.ts';
import type { Range, TemplateParts } from './view.ts';

const within = (ranges: ReadonlyArray<Range>, at: number): boolean =>
  ranges.some(([from, to]) => from <= at && at < to);

/** An Astro file's frontmatter, scripts and template expressions, as the scan's tokenizer finds them. */
export function templateParts(text: string): TemplateParts {
  const found = blocksOf(text);
  const { blocks } = found;
  // Astro reads a quoted value as text.
  const markup = braceExpressions(text, [...blocks, ...found.values]);
  return {
    scripts: found.scripts,
    expressions: [...markup].filter(([start]) => !within(blocks, start)),
    partial: found.partial,
    jsx: true,
  };
}
