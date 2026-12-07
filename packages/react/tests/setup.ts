import { beforeAll } from 'vitest';

// As RTL sets it where Vitest's `globals` are on: an update outside `act` then warns.
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
