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

/** CLDR's parents that a tag does not show, but English's: the regions that read `es-419` before `es`. */
const REGIONS_UNDER: Readonly<Record<string, string>> = {
  'es-419': 'AR BO BR BZ CL CO CR CU DO EC GT HN JP MX NI PA PE PR PY SV US UY VE',
  'pt-PT': 'AO CH CV FR GQ GW LU MO MZ ST TL',
  'zh-HK': 'MO',
};

/** Norwegian Bokmål has two codes. */
const sameLanguage = (a: string, b: string): boolean =>
  a === b || (['nb', 'no'].includes(a) && ['nb', 'no'].includes(b));

/** How well a locale serves a reader of `want`, 0 for another language. */
function closeness({ tag, locale }: Candidate, want: Subtags): number {
  if (!locale || !sameLanguage(locale.language, want.language)) {
    return 0;
  }
  const region = want.region?.toUpperCase();
  const place = locale.region?.toUpperCase();
  // zh-Hant is not zh-Hans: a script outranks a region.
  let score = locale.script === want.script ? 9 : 1;
  if (place === region) {
    score += 4;
  }
  if (region && REGIONS_UNDER[`${locale.language}-${place}`]?.split(' ').includes(region)) {
    score += 2;
  }
  // A tag with no region speaks for them all: `en-CA` finds `en` before `en-GB`.
  return subtags(tag)?.region ? score : score + 1;
}

interface Candidate {
  readonly tag: string;
  readonly locale: Subtags | undefined;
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
    let best: L | undefined;
    let most = 0;
    for (const candidate of candidates) {
      const score = closeness(candidate, want);
      if (score > most) {
        best = candidate.tag;
        most = score;
      }
    }
    if (best !== undefined) {
      return best;
    }
  }
  return sourceLocale;
}
