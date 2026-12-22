import { describe, expect, expectTypeOf, it } from 'vitest';

import { lookup } from '../src/index.ts';
import type { Text } from '../src/index.ts';

const orders = {
  status: { open: (): string => 'Open', closed: (): string => 'Closed' },
  summary: {
    open: ({ count }: { count: number }): string => `${count} open`,
    late: ({ days }: { days: number }): string => `${days} days late`,
  },
  // Fields of a form: groups that share some keys, beside a message.
  field: {
    title: (): string => 'Fields',
    name: { label: (): string => 'Name', hint: (): string => 'As on the card' },
    email: { label: (): string => 'Email' },
  },
};

const text = (field: string, key: string): string | undefined =>
  lookup(lookup(orders.field, field), key)?.();

describe(lookup, () => {
  it('reads the message under a key from data, or falls back', () => {
    expect(
      ['open', 'lost', ''].map((code) => lookup(orders.status, code)?.() ?? code),
    ).toStrictEqual(['Open', 'lost', '']);
  });

  it('reads own keys only: an API may send any string', () => {
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(lookup(orders.status, key)).toBeUndefined();
    }
  });

  it('walks a path, stopping where the catalog does', () => {
    expect(text('name', 'hint')).toBe('As on the card');
    expect(text('email', 'hint')).toBeUndefined();
    expect(text('phone', 'label')).toBeUndefined();
    // A message has no messages, though a function has a `name`.
    expect(text('title', 'name')).toBeUndefined();
  });

  it('types what a key may hold: groups are walked, messages called', () => {
    const [key = ''] = Object.keys(orders.status);
    expectTypeOf(lookup(orders.status, key)).toEqualTypeOf<Text | undefined>();
    expectTypeOf(lookup(lookup(orders.field, key), key)).toEqualTypeOf<Text | undefined>();
    // oxlint-disable-next-line typescript/no-confusing-void-expression -- the type is what is tested
    expectTypeOf(lookup(orders.status.open, key)).toEqualTypeOf<undefined>();
    // Any of them may be the one, so the call passes the params of all.
    expect(lookup(orders.summary, key)?.({ count: 2, days: 3 })).toBe('2 open');
    // @ts-expect-error -- `late` needs its days
    lookup(orders.summary, key)?.({ count: 2 });
    // @ts-expect-error -- the catalog may have none
    expect(() => lookup(orders.status, 'lost')()).toThrow(TypeError);
  });
});
