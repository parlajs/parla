/** A framework whose files hold a template, read by its own compiler. */
export type Framework = 'svelte' | 'vue' | 'astro';

/** Why a framework's files count as read whole. */
export const missingParser = (framework: Framework): string =>
  `${framework === 'astro' ? '`astro` 7.3 or later' : `\`${framework}\``} is not installed, so what each .${framework} file names counts as read`;
