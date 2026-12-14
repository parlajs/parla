import { parseAcceptLanguage } from './acceptLanguage.ts';

interface Subtags {
  readonly language: string;
  readonly script?: string | undefined;
  readonly region?: string | undefined;
}

/** Without `Intl.Locale` (Hermes), the tag's own subtags: `en-US` still matches `en`. */
function subtags(tag: string): Subtags | undefined {
  // Script and region only where they stand, so an extension's `-u-nu-arab` is neither.
  return /^(?<language>[a-z]{2,8})(?:-(?<script>[a-z]{4}))?(?:-(?<region>[a-z]{2}|\d{3}))?(?=-|$)/.exec(
    tag.toLowerCase(),
  )?.groups as Subtags | undefined;
}

/** `zh-TW` → `zh-Hant-TW`: the likely script and region, to compare tags that omit them. */
export function maximize(tag: string): Subtags | undefined {
  // Android reports `it_IT`, which `Intl.Locale` rejects.
  const bcp47 = tag.replaceAll('_', '-');
  try {
    return typeof Intl.Locale === 'function' ? new Intl.Locale(bcp47).maximize() : subtags(bcp47);
  } catch {
    return undefined;
  }
}

/** What `matchLocale` reads of a catalog. */
interface Supported<L extends string> {
  readonly locales: ReadonlyArray<L>;
  readonly sourceLocale: NoInfer<L>;
}

/**
 * The catalog's locale that best matches `requested`, else its source locale: a list such as
 * `navigator.languages`, or `getLocales().map((l) => l.languageTag)` from `expo-localization` in
 * React Native, or an `Accept-Language` header, which a single tag is too.
 */
export function matchLocale<L extends string>(
  { locales: supported, sourceLocale }: Supported<L>,
  requested: string | ReadonlyArray<string> | null | undefined,
): L {
  const tags =
    typeof requested === 'object' && requested !== null
      ? requested
      : parseAcceptLanguage(requested);
  const candidates = supported.map((tag) => ({ tag, locale: maximize(tag) }));
  for (const req of tags) {
    // Android reports `es_ES`.
    const bcp47 = req.replaceAll('_', '-').toLowerCase();
    const exact = supported.find((l) => l.toLowerCase() === bcp47);
    if (exact !== undefined) {
      return exact;
    }
    const want = maximize(req);
    if (!want) {
      continue;
    }
    // Same language; then the same script (zh-Hant ≠ zh-Hans) outranks the same region.
    let best: { tag: L; score: number } | undefined;
    for (const { tag, locale } of candidates) {
      if (locale?.language === want.language) {
        const score =
          (locale.script === want.script ? 2 : 0) + (locale.region === want.region ? 1 : 0);
        if (!best || score > best.score) {
          best = { tag, score };
        }
      }
    }
    if (best) {
      return best.tag;
    }
  }
  return sourceLocale;
}
