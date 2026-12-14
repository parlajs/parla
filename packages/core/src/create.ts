import type { Parla, ParlaOptions, Render } from './instance.ts';
import { createInstance } from './parla.ts';

/** An instance whose rich text is a `string`: every part is text. */
export function createParla(options: ParlaOptions): Parla {
  return createInstance(options);
}

/** An adapter's `createParla`, whose `render` gives rich text its `Node`. */
export function createParlaWith<Node>(
  options: ParlaOptions<Node>,
  render: Render<Node>,
): Parla<Node> {
  return createInstance<Node>({ ...options, ...render });
}
