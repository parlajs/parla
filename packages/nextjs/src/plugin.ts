import path from 'node:path';

export interface ParlaNextOptions {
  /** Folder holding the config. Defaults to the working directory, even under `next dev web`. */
  readonly root?: string;
  /** The config's file. Defaults to `parla.config.ts`, then `.mts`. */
  readonly config?: string;
}

/** A Next.js config as a function, which gets the phase it is loaded in. */
type Configure<Config, Context> = (phase: string, context: Context) => Config | Promise<Config>;

// As in `next/constants`, which Node does not resolve without its extension.
const DEV = 'phase-development-server';
const BUILD = 'phase-production-build';
// Read by the processes a webpack build starts, each loading the config again.
const BUILT = 'PARLA_NEXT_BUILT';

async function start(
  watch: boolean,
  options: { readonly cwd: string; readonly config: string | undefined },
): Promise<void> {
  // Imported here, as `next start` loads the config too, where dev dependencies may be absent.
  const { runBuild } = await import('@parlajs/compiler').catch((error: unknown) => {
    throw new Error('parla: cannot load @parlajs/compiler, a dev dependency of the app', {
      cause: error,
    });
  });
  await runBuild({ ...options, watch, logger: console });
}

/** Next.js calls its config twice in a process, and starts another when the config changes. */
const started = new Map<string, Promise<void>>();

/**
 * Builds the catalogs before `next dev` and `next build`, and in dev on every change. It returns a
 * function, so it goes outside plugins that take a config object.
 */
export function withParla<Config extends object, Context = unknown>(
  config: Config | Configure<Config, Context>,
  options: ParlaNextOptions = {},
): (phase: string, context: Context) => Promise<Config> {
  return async (phase, context) => {
    if (phase === DEV || phase === BUILD) {
      const cwd = path.resolve(options.root ?? '.');
      const key = JSON.stringify([phase, cwd, options.config]);
      if (process.env[BUILT] !== key) {
        const running = started.get(key) ?? start(phase === DEV, { cwd, config: options.config });
        started.set(key, running);
        await running;
        if (phase === BUILD) {
          process.env[BUILT] = key;
        }
      }
    }
    return typeof config === 'function' ? config(phase, context) : config;
  };
}
