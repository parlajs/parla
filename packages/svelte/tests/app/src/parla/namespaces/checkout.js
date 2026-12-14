/**
 * @typedef {object} Runtime What this chunk calls of core's runtime.
 * @property {(parts: Array<unknown>) => unknown} rich Joins a message's parts.
 * @property {(params: object, name: string, children: Array<unknown>) => unknown} tag Renders a tag.
 */

// Shaped as `parla build`'s output, each load as slow as a download.
const checkoutIn =
  (items, [accept, terms]) =>
  async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    return {
      default: (/** @type {Runtime} */ $) => ({
        cart: { items: ({ count }) => `${count} ${items}` },
        terms: (/** @type {object} */ p) => $.rich([accept, $.tag(p, 'link', [terms])]),
      }),
    };
  };

export const checkout = {
  name: 'checkout',
  load: {
    en: checkoutIn('items', ['Accept the ', 'terms']),
    it: checkoutIn('articoli', ['Accetta i ', 'termini']),
  },
};
