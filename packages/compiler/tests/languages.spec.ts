import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createParla } from '@parlajs/core';
import type { Catalog, Namespace } from '@parlajs/core';
import { describe, expect, it } from 'vitest';

import { build } from '../src/build.ts';

import { configModule } from './fixture-config.ts';

const tmp = fileURLToPath(new URL('../../../.tmp', import.meta.url));

function put(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

type Messages = Readonly<Record<string, string>>;

/** Builds `catalogs`, its first locale the source, in a folder of their own. */
async function built(
  name: string,
  catalogs: Readonly<Record<string, Messages>>,
): Promise<{ dir: string; reports: Array<string> }> {
  const dir = path.join(tmp, `languages-test-${name}`);
  const config = {
    locales: Object.keys(catalogs),
    namespaces: { app: { format: 'icu', path: '{locale}.json' } },
  };
  put(path.join(dir, 'parla.config.ts'), configModule(config));
  for (const [locale, messages] of Object.entries(catalogs)) {
    put(path.join(dir, `${locale}.json`), JSON.stringify(messages));
  }
  const { diagnostics } = await build({ cwd: dir });
  return {
    dir,
    reports: diagnostics.map((d) => `${d.level}:${d.code}:${d.locale}:${d.key}:${d.message}`),
  };
}

const imported = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(file).href)) as T;

describe('a translation', () => {
  it('may need fewer branches, or none, but no branch the source lacks', async () => {
    const en = { reply: '{g, select, male {He} female {She} other {They}} replied' };
    const fewer = await built('fewer', {
      en,
      fi: { reply: 'Vastasi' },
      tr: { reply: '{g, select, female {Kız} other {O}} cevapladı' },
      hu: { reply: '{g, select, other {Ő}} válaszolt' },
    });
    expect(fewer.reports).toStrictEqual([]);
    const typo = await built('typo', {
      en,
      it: { reply: '{g, select, femal {Lei} other {Loro}}' },
    });
    expect(typo.reports).toStrictEqual([
      'error:param-mismatch:it:reply:$g is "femal" | (string & {}) here but "female" | "male" | (string & {}) in the source',
    ]);
  });

  it('is warned of params and markup it leaves out', async () => {
    const en = {
      hi: 'Hi {name}, <b>welcome</b>',
      ref: '{k, select, part {Part {part}} page {Page {page}} other {See}}',
      two: '{k, select, a {{p} {q}} b {{p}} other {}}',
    };
    const { reports } = await built('omissions', {
      en,
      it: { ...en, hi: 'Ciao', ref: '{k, select, part {Parte} page {{page}} other {Vedi}}' },
      fr: { ...en, two: '{k, select, a {{q}} b {{p}} other {}}' },
      de: { ...en, two: '{k, select, a {{p} {q}} b {{p}} other {Nichts}}', ref: 'Siehe' },
    });
    expect(reports).toStrictEqual([
      'warning:missing-param:it:hi:leaves out $name, which the source message has',
      'warning:missing-param:it:hi:leaves out markup "b", which the source message has',
      'warning:missing-param:it:ref:leaves out $part, which the source message has',
      'warning:missing-param:fr:two:leaves out $p when $k is "a", which the source message has',
      'warning:missing-param:de:ref:leaves out $part, which the source message has',
      'warning:missing-param:de:ref:leaves out $page, which the source message has',
    ]);
  });

  it('is warned of the plural forms its language uses and it lacks', async () => {
    const none = '{n, plural, =0 {None} other {#}}';
    const { reports } = await built('plurals', {
      en: {
        items: '{n, plural, one {#} other {#}}',
        none,
        rank: '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
      },
      pl: { items: '{n, plural, one {#} other {#}}', none },
      // `many` is for millions in Italian, for decimals in Czech.
      it: {
        items: '{n, plural, one {#} other {#}}',
        none,
        rank: '{n, selectordinal, other {#º}}',
      },
      cs: { items: '{n, plural, one {#} few {#} other {#}}', none },
      ja: { items: '{n, plural, other {#}}', none },
      // One form for every number is a choice: Italian's "file" is its own plural.
      de: { items: '{n, plural, other {#}}', none },
      ga: { items: '{n, plural, =1 {#} =2 {#} few {#} many {#} other {#}}', none },
      // `Intl` knows no plurals of it.
      zxx: { items: '{n, plural, few {#} other {#}}', none },
    });
    expect(reports.filter((r) => !r.includes('untranslated'))).toStrictEqual([
      'warning:missing-plural:pl:items:has no plural form for many, few, which "pl" uses',
    ]);
  });
});

describe('a source message', () => {
  it('that fails to parse is still a key, so its translations are not to remove', async () => {
    const { reports } = await built('unparsed', {
      en: { hi: 'Hi {name', ok: 'OK' },
      it: { hi: 'Ciao', ok: 'OK', old: 'Vecchio' },
    });
    expect(reports).toStrictEqual([
      expect.stringMatching(/^error:invalid-syntax:en:hi:/),
      'warning:unknown-key:it:old:not in "en", so dropped: add it there or remove it',
    ]);
  });

  it('that fails to compile is an error of the source only, not of a locale that lacks it', async () => {
    const { reports } = await built('uncompiled', {
      en: { hi: 'Hi {__proto__}', ok: 'OK' },
      it: { ok: 'OK' },
    });
    expect(reports).toStrictEqual([
      'error:invalid-syntax:en:hi:a param or markup cannot be named "__proto__": rename it',
      'warning:missing-translation:it:hi:untranslated, using "en"',
    ]);
  });

  it('is warned of missing plural forms too', async () => {
    const { reports } = await built('ordinals', {
      en: { rank: '{n, selectordinal, one {#st} other {#th}}' },
    });
    expect(reports).toStrictEqual([
      'warning:missing-plural:en:rank:has no plural form for two, few, which "en" uses',
    ]);
  });
});

describe('borrowed text', () => {
  it('keeps the plural rules it was written for', async () => {
    const { dir } = await built('borrowed', {
      en: {
        items: '{n, plural, one {# item} other {# items}}',
        rank: '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
        both: '{n, plural, one {{g, select, a {A} other {B}}} other {Many}}',
      },
      ja: {},
      'en-GB': {},
      zxx: {},
    });
    const out = path.join(dir, 'src/parla');
    const chunk = (locale: string): string =>
      readFileSync(path.join(out, 'messages', locale, 'app.js'), 'utf8');
    expect(chunk('ja')).toContain('"locale": "en"');
    // The same rules need no detour: it is the source's chunk. `Intl` knows none for `zxx`.
    const loaders = readFileSync(path.join(out, 'namespaces/app.js'), 'utf8');
    expect(loaders).toContain('"en-GB": () => import("../messages/en/app.js")');
    expect(loaders).toContain('"zxx": () => import("../messages/ja/app.js")');
    const { catalog } = await imported<{ catalog: Catalog }>(path.join(out, 'catalog.js'));
    const { app } = await imported<{ app: Namespace }>(path.join(out, 'namespaces/app.js'));
    const t = (await createParla({ catalog, locale: 'ja' }).load([app])) as unknown as {
      app: Record<'items' | 'rank' | 'both', (params: object) => string>;
    };
    expect([1, 2].map((n) => t.app.items({ n }))).toStrictEqual(['1 item', '2 items']);
    expect([1, 2, 3, 11].map((n) => t.app.rank({ n }))).toStrictEqual([
      '1st',
      '2nd',
      '3rd',
      '11th',
    ]);
    expect(t.app.both({ n: 1, g: 'a' })).toBe('A');
  });

  it('names its language only in plurals that pick apart by the rules of the two', async () => {
    const { dir } = await built('picks', {
      en: {
        items: '{n, plural, one {# item} other {# items}}',
        none: '{n, plural, =0 {None} one {# item} other {# items}}',
        rank: '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
        many: '{n, plural, one {# item} many {# of items} other {# items}}',
        fixed: '{n, plural, offset:1 one {# item} other {# items}}',
      },
      // `many` is for millions, and ordinals differ
      it: {},
      // `one` takes 0 too
      fr: {},
    });
    const lines = (locale: string): Array<string> =>
      readFileSync(path.join(dir, 'src/parla/messages', locale, 'app.js'), 'utf8')
        .split('\n')
        .filter((line) => /\$\.c\(.*, v\d/.test(line))
        .map((line) => line.trim().split('"')[1] ?? '');
    expect(lines('en')).toStrictEqual(['rank', 'fixed']);
    expect(lines('it')).toStrictEqual(['rank', 'many', 'fixed']);
    expect(lines('fr')).toStrictEqual(['items', 'none', 'rank', 'many', 'fixed']);
  });

  it('shares the chunk of a locale that has none of its own, and formats as the page', async () => {
    const { dir } = await built('shared', {
      en: { items: '{n, plural, one {# item} other {# items}}' },
      it: {},
      'it-CH': {},
    });
    const out = path.join(dir, 'src/parla');
    expect(
      ['en', 'it', 'it-CH'].filter((l) => existsSync(path.join(out, 'messages', l, 'app.js'))),
    ).toStrictEqual(['en']);
    const { catalog } = await imported<{ catalog: Catalog }>(path.join(out, 'catalog.js'));
    const { app } = await imported<{ app: Namespace }>(path.join(out, 'namespaces/app.js'));
    const parla = createParla({ catalog });
    const read = async (): Promise<Array<string>> => {
      const t = (await parla.load([app])) as unknown as {
        app: { items: (params: { n: number }) => string };
      };
      return [1, 12_345, 1_000_000].map((n) => t.app.items({ n }));
    };
    await expect(read()).resolves.toStrictEqual(['1 item', '12,345 items', '1,000,000 items']);
    await parla.switchLocale('it');
    await expect(read()).resolves.toStrictEqual(['1 item', '12.345 items', '1.000.000 items']);
    await parla.switchLocale('en');
    await expect(read()).resolves.toStrictEqual(['1 item', '12,345 items', '1,000,000 items']);
  });
});
