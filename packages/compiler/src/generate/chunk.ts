// oxlint-disable-next-line typescript/no-empty-object-type -- a type alias cannot refer to itself here
interface ChunkTree extends Map<string, ChunkTree | string> {}

/** Dotted keys as nested groups; `key-conflict` already rules out a key that is also a group. */
export function treeOf(messages: ReadonlyArray<[key: string, fn: string]>): ChunkTree {
  const root: ChunkTree = new Map();
  for (const [key, fn] of messages) {
    const path = key.split('.');
    const leaf = path.pop() ?? key;
    let node = root;
    for (const segment of path) {
      let child = node.get(segment);
      if (typeof child !== 'object') {
        child = new Map();
        node.set(segment, child);
      }
      node = child;
    }
    node.set(leaf, fn);
  }
  return root;
}

// A literal `"__proto__": …` would set the prototype; a computed key defines a property.
const literalKey = (key: string): string =>
  key === '__proto__' ? '["__proto__"]' : JSON.stringify(key);

// From 128 properties V8 gives a literal a dictionary, built ~20× faster than 200 map transitions.
const MAX_LITERAL = 127;

/** A group as an expression: a literal or, when larger, a const that `statements` builds. */
function emitGroup(
  node: ChunkTree,
  { indent, statements }: { indent: string; statements: Array<string> },
): string {
  const inner = `${indent}  `;
  const value = (v: ChunkTree | string): string =>
    typeof v === 'string' ? v : emitGroup(v, { indent: inner, statements });
  const literal = [...node]
    .map(([key, v]) => `${inner}${literalKey(key)}: ${value(v)},`)
    .join('\n');
  if (node.size <= MAX_LITERAL) {
    return `{\n${literal}\n${indent}}`;
  }
  const name = `g${statements.length}`;
  // V8 makes a prototype fast once its reads are hot: named reads of a dictionary cost ~25% more.
  statements.push(`const ${name} = {\n${literal}\n};\nObject.setPrototypeOf({}, ${name});`);
  return name;
}

/**
 * A chunk's factory. In parentheses, so V8 compiles it at once instead of parsing it twice; bigger
 * groups are built in its own body, as V8 runs a function nested there ~5× slower.
 */
export function emitFactory(tree: ChunkTree): string {
  const statements: Array<string> = [];
  const root = emitGroup(tree, { indent: '', statements });
  return statements.length === 0
    ? `(($) => (${root}))`
    : `(($) => {\n${statements.join('\n')}\nreturn ${root};\n})`;
}
