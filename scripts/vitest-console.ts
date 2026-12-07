import { afterEach } from 'vitest';

// Vitest hides what a passing test prints: a framework's dev warning would go unseen.
const printed: Array<string> = [];

for (const method of ['error', 'warn', 'info', 'log', 'debug'] as const) {
  const original = console[method];
  console[method] = (...args: Array<unknown>): void => {
    printed.push(`console.${method}: ${args.map(String).join(' ')}`);
    original(...args);
  };
}

// Registered first, so it runs after the spec's own `afterEach` unmounts and restores spies.
afterEach(() => {
  const lines = printed.splice(0);
  if (lines.length > 0) {
    throw new Error(
      `Unexpected console output; mock it if the test expects it:\n${lines.join('\n')}`,
    );
  }
});
