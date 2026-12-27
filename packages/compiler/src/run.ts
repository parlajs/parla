import { build } from './build.ts';
import type { BuildOptions, BuildResult } from './build.ts';
import { formatDiagnostics, unreported } from './diagnostics.ts';
import { rebuildOnChange } from './watch.ts';

export interface RunOptions extends Pick<BuildOptions, 'cwd' | 'config'> {
  /** Rebuilds on every change until `close`; a catalog error is then only logged. */
  readonly watch?: boolean;
  readonly logger: Pick<Console, 'error' | 'warn'>;
}

/** A build for a bundler's plugin: it logs the diagnostics, and rejects on a catalog error. */
export async function runBuild({
  watch = false,
  logger,
  ...options
}: RunOptions): Promise<{ readonly close: () => void }> {
  const fresh = unreported();
  const run = async (): Promise<BuildResult> => {
    const result = await build(options);
    const { diagnostics, config } = result;
    for (const { level, line } of formatDiagnostics(fresh(diagnostics), config.root)) {
      logger[level === 'error' ? 'error' : 'warn'](`[parla] ${line}`);
    }
    return result;
  };
  const { config, diagnostics } = await run();
  if (watch) {
    return rebuildOnChange(config, {
      run,
      error: (line) => {
        logger.error(line);
      },
    });
  }
  if (diagnostics.some((d) => d.level === 'error')) {
    throw new Error('parla: catalog errors, see above');
  }
  return {
    close: (): void => {
      // nothing to stop
    },
  };
}
