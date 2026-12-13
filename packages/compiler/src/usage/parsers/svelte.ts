import { isNode } from '../ast.ts';
import type { Node } from '../ast.ts';
import { runsIn } from '../patterns.ts';
import type { Expression, TemplateParts } from '../view.ts';

import { importPeer } from './peer.ts';

/** What the scan reads of `svelte/compiler`; its own types are left out of the build's. */
interface SvelteCompiler {
  readonly parse: (text: string, options: { modern: true }) => unknown;
}

// Svelte's own nodes, walked into; any other under one is an expression.
const TEMPLATE = new Set([
  'Fragment',
  'Text',
  'Comment',
  'ExpressionTag',
  'HtmlTag',
  'ConstTag',
  'DebugTag',
  'RenderTag',
  'AttachTag',
  'Attribute',
  'SpreadAttribute',
  'AnimateDirective',
  'BindDirective',
  'ClassDirective',
  'LetDirective',
  'OnDirective',
  'StyleDirective',
  'TransitionDirective',
  'UseDirective',
  'Component',
  'TitleElement',
  'SlotElement',
  'RegularElement',
  'SvelteBody',
  'SvelteComponent',
  'SvelteDocument',
  'SvelteElement',
  'SvelteFragment',
  'SvelteBoundary',
  'SvelteHead',
  'SvelteSelf',
  'SvelteWindow',
  'EachBlock',
  'IfBlock',
  'AwaitBlock',
  'KeyBlock',
  'SnippetBlock',
]);

// Patterns, which run code only in a default or a computed key.
const PATTERNS = new Set([
  'EachBlock.context',
  'AwaitBlock.value',
  'AwaitBlock.error',
  'SnippetBlock.parameters',
  'LetDirective.expression',
]);

const nodes = (value: unknown): Array<Node> =>
  (Array.isArray(value) ? value : [value]).filter((item) => isNode(item));

/** The expressions a template node holds, past its own nodes. */
function expressionsOf(node: Node): Array<Expression> {
  return Object.entries(node).flatMap(([key, value]) =>
    nodes(value).flatMap((child): Array<Expression> => {
      const at = `${node.type}.${key}`;
      if (TEMPLATE.has(child.type)) {
        return expressionsOf(child);
      }
      if (PATTERNS.has(at)) {
        return runsIn(child);
      }
      if (at === 'ConstTag.declaration') {
        return nodes(child['declarations']).flatMap((declarator) => [
          ...nodes(declarator['init']).map(({ start, end }): Expression => [start, end]),
          ...nodes(declarator['id']).flatMap((id) => runsIn(id)),
        ]);
      }
      // A snippet's name.
      return at === 'SnippetBlock.expression' ? [] : [[child.start, child.end]];
    }),
  );
}

/** A Svelte file's scripts and template expressions, read by Svelte's own parser. */
export async function svelteParser(): Promise<(text: string) => TemplateParts> {
  const { parse } = (await importPeer('svelte/compiler')) as SvelteCompiler;
  return (text) => {
    const root = parse(text, { modern: true }) as Node;
    const scripts = [root['instance'], root['module']].flatMap((script) =>
      isNode(script) ? nodes(script['content']).map(({ start, end }) => [start, end] as const) : [],
    );
    // `<svelte:options>` takes only static values.
    const expressions = nodes(root['fragment']).flatMap((node) => expressionsOf(node));
    return { scripts, expressions, partial: false, jsx: false };
  };
}
