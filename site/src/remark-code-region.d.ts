// Pinned to 0.2.0, which ships no types: 0.3.0 lost its publish provenance (Renovate holds it): https://github.com/patricker/remark-code-region/issues/2
declare module 'remark-code-region' {
  export interface Options {
    readonly rootDir: string;
    readonly strip: ReadonlyArray<RegExp>;
  }

  /** Fills the tree's fences that have a `reference`: typed loosely, as Astro's mdast types are its own. */
  export default function remarkCodeRegion(
    options: Options,
  ): (tree: { readonly type: string; readonly children?: ReadonlyArray<object> }) => void;

  export const PRESET_STRIP: { readonly js: ReadonlyArray<RegExp> };
}
