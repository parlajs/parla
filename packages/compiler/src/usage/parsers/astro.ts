import { isNode } from '../ast.ts';
import type { Node } from '../ast.ts';
import type { Expression, Range, TemplateParts } from '../view.ts';

import { importAstroCompiler } from './peer.ts';

/** What the scan reads of `@astrojs/compiler-rs`; its own types are left out of the build's. */
interface AstroCompiler {
  readonly parse: (text: string) => {
    readonly ast: unknown;
    readonly diagnostics: ReadonlyArray<{ readonly severity: string }>;
  };
}

const nodes = (value: unknown): Array<Node> =>
  (Array.isArray(value) ? value : [value]).filter((item) => isNode(item));

/** A program's offsets, or none for an empty one, as a script that failed to parse leaves. */
const programOf = (holder: Node): Array<Range> =>
  nodes(holder['program']).flatMap(({ start, end }): Array<Range> =>
    end > start ? [[start, end]] : [],
  );

/** Each script and expression under `node`; an expression's own JSX stays in it. */
function walk(node: Node, found: { scripts: Array<Range>; expressions: Array<Expression> }): void {
  if (node.type === 'AstroScript') {
    found.scripts.push(...programOf(node));
    return;
  }
  const inner = node['expression'] ?? node['argument'];
  if (node.type === 'JSXExpressionContainer' || node.type.startsWith('JSXSpread')) {
    const expressions = nodes(inner).filter(({ type }) => type !== 'JSXEmptyExpression');
    found.expressions.push(...expressions.map(({ start, end }): Expression => [start, end]));
    return;
  }
  for (const value of Object.values(node)) {
    for (const child of nodes(value)) {
      walk(child, found);
    }
  }
}

/** An Astro file's frontmatter, scripts and template expressions, read by Astro's own compiler. */
export async function astroParser(): Promise<(text: string) => TemplateParts> {
  const { parse } = (await importAstroCompiler()) as AstroCompiler;
  return (text) => {
    const { ast, diagnostics } = parse(text);
    const root = ast as Node;
    const found = {
      scripts: nodes(root['frontmatter']).flatMap((frontmatter) => programOf(frontmatter)),
      expressions: [],
    };
    for (const node of nodes(root['body'])) {
      walk(node, found);
    }
    const partial = diagnostics.some(({ severity }) => severity === 'error');
    return { ...found, partial, jsx: true };
  };
}
