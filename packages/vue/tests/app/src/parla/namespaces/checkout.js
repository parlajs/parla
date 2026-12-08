// Shaped as `parla build`'s output, each load as slow as a download.
const checkoutIn = (items) => async () => {
  await new Promise((resolve) => {
    setTimeout(resolve, 10);
  });
  return { default: () => ({ cart: { items: ({ count }) => `${count} ${items}` } }) };
};

export const checkout = {
  name: 'checkout',
  load: { en: checkoutIn('items'), it: checkoutIn('articoli') },
};
