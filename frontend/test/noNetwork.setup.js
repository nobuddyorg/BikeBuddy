import { vi } from 'vitest';

// A test that asks the network by mistake must not reach a real service.
globalThis.fetch = vi.fn(async (input) => {
  throw new Error(`A unit test asked for ${input?.url ?? input}: stub fetch`);
});
