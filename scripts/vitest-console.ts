import { afterAll, afterEach } from 'vitest';

// Vitest hides what a passing test prints: a framework's dev warning would go unseen.
const printed: Array<string> = [];

for (const method of ['error', 'warn', 'info', 'log', 'debug'] as const) {
  const original = console[method];
  console[method] = (...args: Array<unknown>): void => {
    printed.push(`console.${method}: ${args.map(String).join(' ')}`);
    original(...args);
  };
}

function check(): void {
  const lines = printed.splice(0);
  if (lines.length > 0) {
    throw new Error(
      `Unexpected console output, maybe from an earlier test's timer: fix its cause, or assert it where it is expected:\n${lines.join('\n')}`,
    );
  }
}

// Registered first, so it runs after the spec's own `afterEach` unmounts and restores spies.
afterEach(check);
// What the file's last test prints late.
afterAll(async () => {
  await new Promise((resolve) => {
    setTimeout(resolve, 50);
  });
  check();
});
