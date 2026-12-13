import { closingBrace } from './braces.ts';
import type { Range } from './view.ts';

const FRONTMATTER = /^﻿?\s*---[ \t]*\r?\n(?<body>[\s\S]*?)\r?\n[ \t]*---[ \t]*/d;
// A fence with code on its line, `---import …`, which FRONTMATTER does not take.
const FENCE = /^﻿?\s*---/;
// `<style-switcher>` is not `<style>`.
const TAG = /<\/?(?<name>[A-Za-z][\w:.-]*)/y;

const BLOCKS = /^(?:script|style)$/;
const IS_RAW = /\sis:raw(?=[\s=/>])/;

interface TagEnd {
  readonly end: number;
  readonly selfClosing: boolean;
  /** Its quoted values, quotes left out. */
  readonly values: Array<Range>;
}

/** Where a tag whose name ends at `from` ends, past its `>`, and whether it closes itself. */
function tagEnd(text: string, from: number): TagEnd {
  const values: Array<Range> = [];
  let last = '';
  for (let j = from; j < text.length; j += 1) {
    const c = text[j] ?? '';
    if (c === '>') {
      return { end: j + 1, selfClosing: last === '/', values };
    }
    if ((c === '"' || c === "'") && last === '=') {
      const value = j + 1;
      j = text.indexOf(c, value);
      j = j === -1 ? text.length : j;
      values.push([value, j]);
    } else if (c === '{') {
      j = closingBrace(text, j);
    }
    last = /\s/.test(c) ? last : c;
  }
  return { end: text.length, selfClosing: false, values };
}

/** Where the element named `name` whose body starts at `from` closes. */
function closerOf(text: string, { name, from }: { name: string; from: number }): number {
  const closer = new RegExp(`</${name.replaceAll('.', String.raw`\.`)}(?=[\\s>/])`, 'g');
  closer.lastIndex = from;
  return closer.exec(text)?.index ?? text.length;
}

interface Tag extends TagEnd {
  readonly name: string;
  readonly closing: boolean;
}

/** The tag that opens at `i`, if one does. */
function tagAt(text: string, i: number): Tag | undefined {
  TAG.lastIndex = i;
  const match = text[i] === '<' ? TAG.exec(text) : null;
  if (!match) {
    return undefined;
  }
  const name = match.groups?.['name'] ?? '';
  return { name, closing: text[i + 1] === '/', ...tagEnd(text, TAG.lastIndex) };
}

/** A template's blocks, and its tags with their quoted values. */
interface Blocks {
  readonly blocks: Array<Range>;
  readonly scripts: Array<Range>;
  readonly values: Array<Range>;
  /** An Astro frontmatter whose fences the scan cannot find. */
  readonly partial: boolean;
}

/** Records the tag that opens at `i`, and the block it opens; where the scan goes on. */
function pastTag(text: string, { i, tag, found }: { i: number; tag: Tag; found: Blocks }): number {
  found.values.push(...tag.values);
  if (tag.closing || tag.selfClosing) {
    return tag.end;
  }
  if (!IS_RAW.test(text.slice(i, tag.end)) && !BLOCKS.test(tag.name)) {
    return tag.end;
  }
  const close = closerOf(text, { name: tag.name, from: tag.end });
  // The opening tag may hold expressions: `<script define:vars={{ … }}>`.
  found.blocks.push([tag.end, close]);
  if (tag.name === 'script') {
    found.scripts.push([tag.end, close]);
  }
  return close;
}

/**
 * Every script, style and comment block of an Astro file, and the scripts' bodies. A block opens
 * only at a tag: text in a quote or `{…}` opens none.
 */
export function blocksOf(text: string): Blocks {
  const frontmatter = FRONTMATTER.exec(text);
  const partial = !frontmatter && FENCE.test(text);
  const found: Blocks = { blocks: [], scripts: [], values: [], partial };
  if (frontmatter) {
    found.blocks.push([frontmatter.index, frontmatter.index + frontmatter[0].length]);
    found.scripts.push(frontmatter.indices?.groups?.['body'] ?? [0, 0]);
  }
  let i = frontmatter ? frontmatter.index + frontmatter[0].length : 0;
  while (i < text.length) {
    const comment = text.startsWith('<!--', i) ? text.indexOf('-->', i + 4) : undefined;
    const past = text[i] === '{' ? closingBrace(text, i) + 1 : i;
    const tag = past === i && comment === undefined ? tagAt(text, i) : undefined;
    if (comment !== undefined) {
      const end = comment === -1 ? text.length : comment + 3;
      found.blocks.push([i, end]);
      i = end;
    } else if (tag) {
      i = pastTag(text, { i, tag, found });
    } else {
      i = Math.max(past, i + 1);
    }
  }
  return found;
}
