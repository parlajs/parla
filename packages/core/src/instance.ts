import type { Catalog, FunctionName, Locale, MarkupName } from './catalog.ts';
import type { Markup, WrapTag } from './markup.ts';
import type { Loaded, Namespace } from './namespace.ts';
import type { MessageFunction, WrapRich } from './runtime.ts';

/** Required, with every declared name, once the config declares any. */
type Declared<K extends string, Name extends string, V> = [Name] extends [never]
  ? Partial<Record<K, undefined>>
  : Record<K, Readonly<Record<Name, V>>>;

export type ParlaOptions<Node = string> = {
  catalog: Catalog;
  /** Initial locale. Defaults to the source locale. */
  locale?: Locale;
  /**
   * IANA zone for `:date`, `:time` and `:datetime` unless a message sets `timeZone`. Defaults to the
   * host's, which on a server is rarely the reader's.
   */
  timeZone?: string;
} & Declared<'functions', FunctionName, MessageFunction> &
  Declared<'markup', MarkupName, NoInfer<Markup<Node>>> &
  Escape<Node>;

// Only text output needs it: React escapes text itself, so escaping first would show `&lt;`.
type Escape<Node> = [Node] extends [string]
  ? {
      /** Escapes each param's text, e.g. `escapeHtml` in HTML emails; translations stay as written. */
      escape?: (text: string) => string;
    }
  : { escape?: never };

/** How an adapter renders rich text. `Node` is inferred from `wrapRich` alone. */
export interface Render<Node> {
  /** Turns message parts with markup into one node. */
  readonly wrapRich?: WrapRich<Node>;
  /** Renders a tag from its value, where a tag takes more than a callback. */
  readonly wrapTag?: NoInfer<WrapTag<Node>>;
}

export interface Parla<Node = string> {
  readonly locale: Locale;
  readonly locales: ReadonlyArray<Locale>;
  /** Whether a switch is downloading its locale. */
  readonly pending: boolean;
  /** Why the last switch failed, until the next one starts. */
  readonly error: unknown;
  /**
   * Loads what is on screen for `locale`, then switches, so nothing suspends: kept namespaces loaded or
   * loading in the current locale, whose failure rejects. `false` once a later switch took its place,
   * as the locale may never have been this one.
   */
  readonly switchLocale: (locale: Locale) => Promise<boolean>;
  /**
   * Loads the namespaces in `locale`, by default the current one and the one on screen while an
   * adapter holds a switch back: another locale preloads it. A failure is forgotten, so the next call
   * tries again. Throws at once for a namespace missing a locale. Switches load them too, until a
   * `retain` of them is released.
   */
  readonly load: <const L extends ReadonlyArray<Namespace>>(
    namespaces: L,
    locale?: Locale,
  ) => Promise<Loaded<L, Node>>;
  /**
   * `t`, if the namespaces are loaded in `locale`, by default the current one; never downloads. The
   * same list returns the same `t` as `load`.
   */
  readonly loaded: <const L extends ReadonlyArray<Namespace>>(
    namespaces: L,
    locale?: Locale,
  ) => Loaded<L, Node> | undefined;
  /**
   * Has switches load the namespaces until the returned function is called: what is on screen, so a
   * switch never downloads, nor fails on, a namespace no longer shown.
   */
  readonly retain: (namespaces: ReadonlyArray<Namespace>) => () => void;
  /** Called after each change to `locale`, `pending` or `error`. */
  readonly subscribe: (listener: () => void) => () => void;
}
