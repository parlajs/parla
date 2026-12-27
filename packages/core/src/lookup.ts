/** What a group holds, each member of a union apart; a message holds nothing. */
type Entry<G> = G extends (...args: never) => unknown
  ? never
  : G extends object
    ? G[keyof G]
    : never;

/**
 * The message or group under a key from data, or `undefined` when the catalog has none: an API's value
 * may be any string, and `constructor` is no message.
 *
 * @example `lookup(t.orders.status, code)?.() ?? code`
 */
export function lookup<G extends object>(group: G | undefined, key: string): Entry<G> | undefined {
  return typeof group === 'object' && Object.hasOwn(group, key)
    ? ((group as Record<string, unknown>)[key] as Entry<G>)
    : undefined;
}
