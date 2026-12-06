import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Check, DiagnosticInput } from '@x18n/core';
import { parseSync } from 'oxc-parser';

import { isNode, stringValue } from './ast.ts';
import type { Node } from './ast.ts';
import { blocksOf, scriptView, viewName } from './templates.ts';
import type { Declared } from './types.ts';

// React renders a component anew, so only these adapters hand out a `t` that a component reads once.
const FOLLOWING = new Set(['@parlajs/solid', '@parlajs/svelte', '@parlajs/vue']);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const TEMPLATE = /\.(?:vue|svelte)$/;

interface Range {
  readonly start: number;
  readonly end: number;
}

/** A name for `useParla`'s `t`, or for its result read as `name.t`, in the function that called it. */
interface Source {
  readonly name: string;
  readonly result: boolean;
  readonly scope: Node;
}

function children(node: Node): Array<Node> {
  return Object.values(node).flatMap((value: unknown) =>
    (Array.isArray(value) ? value : [value]).filter((child) => isNode(child)),
  );
}

/** Local names of `useParla` imported from an adapter whose `t` follows the locale. */
function hooksOf(program: Node): Set<string> {
  const out = new Set<string>();
  for (const statement of program['body'] as Array<Node>) {
    const source = statement.type === 'ImportDeclaration' ? stringValue(statement['source']) : '';
    for (const specifier of FOLLOWING.has(source ?? '')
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

/** The hook call `init` holds, past an `await`. */
function hookCall(init: unknown, hooks: ReadonlySet<string>): boolean {
  const call = isNode(init) && init.type === 'AwaitExpression' ? init['argument'] : init;
  const callee = isNode(call) && call.type === 'CallExpression' ? call['callee'] : undefined;
  return isNode(callee) && hooks.has(callee['name'] as string);
}

/** `t` in `{ t }` or `{ t: value }`. */
function tValue(pattern: Node): Node | undefined {
  const properties = pattern.type === 'ObjectPattern' ? (pattern['properties'] as Array<Node>) : [];
  const property = properties.find(({ key }) => isNode(key) && key['name'] === 't');
  return isNode(property?.['value']) ? property['value'] : undefined;
}

/** Whether `ancestors`, innermost last, put a read in code that runs again: a function, JSX or `$derived`. */
function reruns(ancestors: ReadonlyArray<Node>, scope: Node): boolean {
  for (let i = ancestors.length - 1; ancestors[i] !== scope; i -= 1) {
    const node = ancestors[i] as Node;
    const callee = node.type === 'CallExpression' ? node['callee'] : undefined;
    const derived =
      isNode(callee) &&
      (callee['name'] === '$derived' ||
        (isNode(callee['object']) && callee['object']['name'] === '$derived'));
    if (FUNCTIONS.has(node.type) || node.type === 'JSXExpressionContainer' || derived) {
      return true;
    }
  }
  return false;
}

/** Ranges where a namespace is read once from a `t` that follows the locale, keeping the first one. */
export function frozenReads(file: string, text: string): Array<Range> {
  const template = TEMPLATE.test(file);
  const { program } = template
    ? parseSync(viewName(file), scriptView(file, text))
    : parseSync(file, text);
  const root = program as unknown as Node;
  const hooks = hooksOf(root);
  if (hooks.size === 0) {
    return [];
  }
  const scripts = template ? blocksOf(file, text).scripts : [[0, text.length] as const];
  const inScript = (at: number): boolean => scripts.some(([from, to]) => from <= at && at < to);
  const sources: Array<Source> = [];
  const out: Array<Range> = [];
  const sourceOf = (name: unknown, at: number): Source | undefined =>
    sources
      .filter((s) => s.name === name && s.scope.start <= at && at < s.scope.end)
      .toSorted((a, b) => a.scope.end - a.scope.start - (b.scope.end - b.scope.start))[0];
  const frozen = (
    node: Node,
    { ancestors, source }: { ancestors: Array<Node>; source?: Source },
  ): void => {
    if (source && inScript(node.start) && !reruns(ancestors, source.scope)) {
      out.push({ start: node.start, end: node.end });
    }
  };

  const visit = (node: Node, ancestors: Array<Node>, scope: Node): void => {
    if (node.type === 'VariableDeclarator' && hookCall(node['init'], hooks) && isNode(node['id'])) {
      const { id } = node;
      const value = tValue(id);
      if (id.type === 'Identifier') {
        sources.push({ name: id['name'] as string, result: true, scope });
      } else if (value?.type === 'Identifier') {
        sources.push({ name: value['name'] as string, result: false, scope });
      } else if (value?.type === 'ObjectPattern') {
        frozen(value, { ancestors, source: { name: '', result: false, scope } });
      }
    }
    // `const { checkout } = t`.
    const { init, id } = node;
    if (node.type === 'VariableDeclarator' && isNode(init) && init.type === 'Identifier') {
      const source = sourceOf(init['name'], node.start);
      if (isNode(id) && id.type === 'ObjectPattern' && source && !source.result) {
        frozen(id, { ancestors, source });
      }
    }
    // `t.checkout`, or `messages.t.checkout` on a result kept whole.
    const { object } = node;
    if (node.type === 'MemberExpression' && isNode(object)) {
      const own = object.type === 'Identifier' ? sourceOf(object['name'], node.start) : undefined;
      const whole =
        object.type === 'MemberExpression' && isNode(object['object']) && isNode(object['property'])
          ? sourceOf(object['object']['name'], node.start)
          : undefined;
      if (own && !own.result) {
        frozen(node, { ancestors, source: own });
      } else if (whole?.result && (object['property'] as Node)['name'] === 't') {
        frozen(node, { ancestors, source: whole });
      }
    }
    const inner = FUNCTIONS.has(node.type) ? node : scope;
    for (const child of children(node)) {
      visit(child, [...ancestors, node], inner);
    }
  };
  visit(root, [], root);
  return out;
}

const MESSAGE =
  'Read once, this namespace keeps the first locale: read `t.ns` where it renders, or in a function, `computed`, `createMemo` or `$derived`.';

/** Warns of a namespace read once from a `t` that follows the locale. */
export function frozenCheck(declared: Declared): Check {
  return {
    id: 'parla-frozen-namespace',
    defaultSeverity: 'warning',
    description: 'A namespace read once from a `t` that follows the locale keeps the first locale',
    *run(ctx): Generator<DiagnosticInput> {
      const files = new Set<string>();
      for (const usage of ctx.usages()) {
        if (usage.kind === 'accessor') {
          files.add(usage.path);
        }
      }
      for (const file of declared.root ? files : []) {
        let text: string;
        try {
          text = readFileSync(path.join(declared.root, file), 'utf8');
        } catch {
          continue;
        }
        for (const range of frozenReads(file, text)) {
          yield { message: MESSAGE, location: { path: file, range } };
        }
      }
    },
  };
}
