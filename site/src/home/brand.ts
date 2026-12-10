/** Shows the header's logo once the home's own scrolls under the header, so the page shows one at a time. */
export function watchBrand(brand: Element): void {
  const root = document.documentElement;
  const header = document.querySelector('header')?.offsetHeight ?? 0;
  new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting } of entries) {
        root.toggleAttribute('data-home-brand', isIntersecting);
      }
    },
    { rootMargin: `-${header}px 0px 0px 0px` },
  ).observe(brand);
}
