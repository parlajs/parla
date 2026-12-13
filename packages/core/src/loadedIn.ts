import type { Locale } from './catalog.ts';
import type { Parla } from './instance.ts';
import { parlaMessage } from './message.ts';
import type { Loaded, Namespace } from './namespace.ts';

/** `t` in `locale`, or a Parla error naming the namespaces nothing loaded for it. */
export function loadedIn<Node, const L extends ReadonlyArray<Namespace>>(
  parla: Parla<Node>,
  { namespaces, locale }: { readonly namespaces: L; readonly locale: Locale },
): Loaded<L, Node> {
  const t = parla.loaded(namespaces, locale);
  if (t) {
    return t;
  }
  const missing = namespaces
    .filter((namespace) => !parla.loaded([namespace], locale))
    .map(({ name }) => `"${name}"`);
  const [verb, pronoun] = missing.length === 1 ? ['is', 'it'] : ['are', 'them'];
  throw new Error(
    parlaMessage(
      `${missing.join(', ')} ${verb} not loaded for "${locale}": load ${pronoun} in the route's loader, or in a <ParlaLoad> above this component`,
    ),
  );
}
