/**
 * Augmented by an adapter whose tags take more than a callback, one member per adapter: the node
 * its instances render, and what a tag takes for it.
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- the augmentation target
export interface TagRegistry {}

interface Tagged {
  readonly node: unknown;
  readonly tag: unknown;
}

// Both ways, so `string` does not pick an adapter whose node holds strings.
type TagFor<Node, R> = R extends Tagged
  ? [Node] extends [R['node']]
    ? [R['node']] extends [Node]
      ? R['tag']
      : never
    : never
  : never;

type Registered<Node> = TagFor<Node, TagRegistry[keyof TagRegistry]>;

/** What a tag takes for an instance whose rich text is `Node`: a callback, unless its adapter says otherwise. */
export type Markup<Node> = [Registered<Node>] extends [never]
  ? (children: Node) => Node
  : Registered<Node>;

/** Turns a tag's value, the call's or the instance's default, and its children into a node. */
export type WrapTag<Node> = (tag: Markup<Node>, children: Node) => Node;
