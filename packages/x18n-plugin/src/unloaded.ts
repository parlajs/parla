import type { Check, DiagnosticInput } from '@x18n/core';

import { isNode, segmentOf, stringValue } from './ast.ts';
import type { Node } from './ast.ts';
import type { Declared, Sites } from './types.ts';

// React's and Solid's `useParla` load what they name; these only read what is loaded.
const READ_ONLY = new Set(['@parlajs/svelte', '@parlajs/vue']);
const TEMPLATE_LIST = /\s:?namespaces=(?:"(?<quoted>[^"]*)"|\{(?<braced>[^}]*)\})/g;
const NAME = /[A-Za-z_$][\w$]*/g;

/** Local names of `useParla` from an adapter that only reads. */
function readersOf(program: Node): Set<string> {
  const out = new Set<string>();
  for (const statement of program['body'] as Array<Node>) {
    const source = statement.type === 'ImportDeclaration' ? stringValue(statement['source']) : '';
    for (const specifier of READ_ONLY.has(source ?? '')
      ? (statement['specifiers'] as Array<Node>)
      : []) {
      const { imported, local } = specifier;
      if (isNode(imported) && imported['name'] === 'useParla' && isNode(local)) {
        out.add(local['name'] as string);
      }
    }
  }
  return out;
}

/** The namespace objects among `[a, b]`'s elements, each with its node. */
function listed(
  arg: unknown,
  imports: ReadonlyMap<string, string>,
): Array<{ namespace: string; node: Node }> {
  const elements = isNode(arg) && arg.type === 'ArrayExpression' ? arg['elements'] : [];
  return (elements as Array<unknown>).flatMap((node) => {
    const namespace = isNode(node) ? imports.get(node['name'] as string) : undefined;
    return isNode(node) && namespace !== undefined ? [{ namespace, node }] : [];
  });
}

/** A list some code loads: `x.load([…])`, or a `namespaces: […]` option. */
function loadedList(node: Node): unknown {
  const { callee, key, value } = node;
  if (node.type === 'CallExpression' && isNode(callee) && callee.type === 'MemberExpression') {
    return segmentOf(callee)?.name === 'load' ? (node['arguments'] as Array<Node>)[0] : undefined;
  }
  const named = isNode(key) && (key['name'] === 'namespaces' || stringValue(key) === 'namespaces');
  return node.type === 'Property' && named ? value : undefined;
}

/** What a file loads, and what its Vue or Svelte `useParla` calls read. */
export function sitesOf(
  program: Node,
  { text, imports }: { text: string; imports: ReadonlyMap<string, string> },
): Sites {
  const readers = readersOf(program);
  const sites: Sites = { loads: [], reads: [] };
  const visit = (node: Node): void => {
    const { callee } = node;
    const [first] = (node['arguments'] as Array<Node> | undefined) ?? [];
    if (node.type === 'CallExpression' && isNode(callee) && readers.has(callee['name'] as string)) {
      for (const { namespace, node: element } of listed(first, imports)) {
        sites.reads.push({ namespace, range: { start: element.start, end: element.end } });
      }
    }
    sites.loads.push(...listed(loadedList(node), imports).map(({ namespace }) => namespace));
    for (const child of Object.values(node).flat()) {
      if (isNode(child)) {
        visit(child);
      }
    }
  };
  visit(program);
  // `<ParlaLoad :namespaces="[a]">`, or `namespaces={[a]}` in Svelte or JSX.
  for (const match of text.matchAll(TEMPLATE_LIST)) {
    const list = match.groups?.['quoted'] ?? match.groups?.['braced'] ?? '';
    for (const [name] of list.matchAll(NAME)) {
      const namespace = imports.get(name);
      if (namespace !== undefined) {
        sites.loads.push(namespace);
      }
    }
  }
  return sites;
}

/** Warns of a namespace a Vue or Svelte `useParla` reads that no code loads. */
export function unloadedCheck(declared: Declared): Check {
  return {
    id: 'parla-unloaded-namespace',
    defaultSeverity: 'warning',
    description: 'A namespace that a Vue or Svelte `useParla` reads, and no code loads',
    *run(ctx): Generator<DiagnosticInput> {
      // A file deleted since its scan has no text.
      const live = [...declared.sites].filter(([file]) => ctx.text(file) !== undefined);
      const loaded = new Set(live.flatMap(([, { loads }]) => loads));
      for (const [file, { reads }] of live) {
        for (const { namespace, range } of reads.filter((read) => !loaded.has(read.namespace))) {
          yield {
            message: `No code loads "${namespace}", so \`useParla\` throws: load it in the route's loader, or in a <ParlaLoad> above this component.`,
            location: { path: file, range },
          };
        }
      }
    },
  };
}
