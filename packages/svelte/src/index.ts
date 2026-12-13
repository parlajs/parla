// What apps and generated catalogs import of core.
export * from '@parlajs/core/app';
export {
  createParla,
  type Loaded,
  type Parla,
  type ParlaOptions,
  type Translations,
} from './parla.ts';
export { ParlaLoad } from './load.ts';
export { ParlaProvider } from './provider.ts';
export { Rich } from './rich.ts';
export { useLocale } from './useLocale.ts';
export { useParla } from './useParla.ts';
