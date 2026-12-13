import { closingBrace } from './braces.ts';
import type { Range } from './braces.ts';

const FRONTMATTER = /^\uFEFF?\s*---[ \t]*\r?\n(?<body>[\s\S]*?)\r?\n---[ \t]*/d;
// `<style-switcher>` is not `<style>`.
const TAG = /<\/?(?<name>[A-Za-z][\w:.-]*)/y;

type Kind = 'vue' | 'svelte' | 'astro';
const BLOCKS = /^(?:script|style)$/;

interface TagEnd {
  readonly end: number;
  readonly selfClosing: boolean;
  /** Its quoted values, quotes left out. */
  readonly values: Array<Range>;
}

/** Where a tag whose name ends at `from` ends, past its `>`, and whether it closes itself. */
function tagEnd(text: string, { from, kind }: { from: number; kind: Kind }): TagEnd {
  const values: Array<Range> = [];
  let last = '';
  for (let j = from; j < text.length; j += 1) {
    const c = text[j] ?? '';
    if (c === '>') {
      return { end: j + 1, selfClosing: last === '/', values };
    }
    if ((c === '"' || c === "'") && last === '=') {
      // Svelte reads `{…}` in a quoted value, `title="{a ? 'x' : 'y'}"`.
      const value = j + 1;
      for (j += 1; j < text.length && text[j] !== c; j += 1) {
        j = kind === 'svelte' && text[j] === '{' ? closingBrace(text, j) : j;
      }
      values.push([value, j]);
    } else if (c === '{' && kind !== 'vue') {
      j = closingBrace(text, j);
    }
    last = /\s/.test(c) ? last : c;
  }
  return { end: text.length, selfClosing: false, values };
}

/** Where the element named `name` whose body starts at `from` closes, and where its closing tag ends. */
function closerOf(text: string, { name, from }: { name: string; from: number }): Range {
  const closer = new RegExp(`</${name.replaceAll('.', String.raw`\.`)}(?=[\\s>/])`, 'g');
  closer.lastIndex = from;
  const at = closer.exec(text)?.index;
  if (at === undefined) {
    return [text.length, text.length];
  }
  const end = text.indexOf('>', at);
  return [at, end === -1 ? text.length : end + 1];
}

interface Tag extends TagEnd {
  readonly name: string;
  readonly closing: boolean;
}

/** The tag that opens at `i`, if one does. */
function tagAt(text: string, { i, kind }: { i: number; kind: Kind }): Tag | undefined {
  TAG.lastIndex = i;
  const match = text[i] === '<' ? TAG.exec(text) : null;
  if (!match) {
    return undefined;
  }
  const name = match.groups?.['name'] ?? '';
  return { name, closing: text[i + 1] === '/', ...tagEnd(text, { from: TAG.lastIndex, kind }) };
}

/** Where an expression that opens at `i` ends: `{{…}}` in a Vue template, `{…}` elsewhere; else `i`. */
function pastExpression(
  text: string,
  { i, kind, depth }: { i: number; kind: Kind; depth: number },
): number {
  if (kind !== 'vue') {
    return text[i] === '{' ? closingBrace(text, i) + 1 : i;
  }
  if (depth === 0 || !text.startsWith('{{', i)) {
    return i;
  }
  // Unclosed, Vue reads it as text.
  const end = text.indexOf('}}', i + 2);
  return end === -1 ? i + 2 : end + 2;
}

function kindOf(path: string): Kind {
  if (path.endsWith('.vue')) {
    return 'vue';
  }
  return path.endsWith('.astro') ? 'astro' : 'svelte';
}

/** A template's blocks, and its tags with their quoted values. */
interface Blocks {
  readonly blocks: Array<Range>;
  readonly scripts: Array<Range>;
  readonly styles: Array<Range>;
  readonly tags: Array<Range>;
  readonly values: Array<Range>;
}

/**
 * Every script, style and comment block of a file, and the scripts' and styles' bodies. A block
 * opens only at a tag: text in a quote, `{…}` or `{{…}}` opens none. Vue's are its top-level ones.
 */
export function blocksOf(path: string, text: string): Blocks {
  const { blocks, scripts, styles, tags, values }: Blocks = {
    blocks: [],
    scripts: [],
    styles: [],
    tags: [],
    values: [],
  };
  const kind = kindOf(path);
  const frontmatter = kind === 'astro' ? FRONTMATTER.exec(text) : null;
  if (frontmatter) {
    blocks.push([frontmatter.index, frontmatter.index + frontmatter[0].length]);
    scripts.push(frontmatter.indices?.groups?.['body'] ?? [0, 0]);
  }
  // Vue's open `<template>` elements: a block is one outside them.
  let depth = 0;
  let i = frontmatter ? frontmatter.index + frontmatter[0].length : 0;
  while (i < text.length) {
    const comment = text.startsWith('<!--', i) ? text.indexOf('-->', i + 4) : undefined;
    const past = pastExpression(text, { i, kind, depth });
    const tag = past === i && comment === undefined ? tagAt(text, { i, kind }) : undefined;
    if (comment !== undefined) {
      const end = comment === -1 ? text.length : comment + 3;
      blocks.push([i, end]);
      i = end;
    } else if (tag) {
      tags.push([i, tag.end]);
      values.push(...tag.values);
      if (kind === 'vue' && tag.name === 'template' && !tag.selfClosing) {
        depth = Math.max(0, depth + (tag.closing ? -1 : 1));
      }
      const isBlock =
        kind === 'vue' ? depth === 0 && tag.name !== 'template' : BLOCKS.test(tag.name);
      if (isBlock && !tag.closing && !tag.selfClosing) {
        const [close, after] = closerOf(text, { name: tag.name, from: tag.end });
        // Astro's opening tag may hold expressions: `<script define:vars={{ … }}>`.
        blocks.push(kind === 'astro' ? [tag.end, close] : [i, after]);
        if (BLOCKS.test(tag.name)) {
          (tag.name === 'script' ? scripts : styles).push([tag.end, close]);
        }
        i = after;
      } else {
        i = tag.end;
      }
    } else {
      i = Math.max(past, i + 1);
    }
  }
  return { blocks, scripts, styles, tags, values };
}
