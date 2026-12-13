/** The converter multiplies selectors; five plurals of Arabic's six forms make 7,776 variants. */
const MAX_VARIANTS = 10_000;

/** Throws where a message has over `MAX_VARIANTS` variants: the converter writes its text once per variant. */
export function limitVariants(variants: number): void {
  if (variants > MAX_VARIANTS) {
    throw new Error(
      `ICU plurals and selects multiply to over ${MAX_VARIANTS} variants: split the message`,
    );
  }
}
