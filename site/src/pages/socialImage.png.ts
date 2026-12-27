import { readFile } from 'node:fs/promises';

import type { APIRoute } from 'astro';

/** The image GitHub shows too, from its one copy. */
export const GET: APIRoute = async () =>
  new Response(new Uint8Array(await readFile('../.github/assets/socialImage.png')), {
    headers: { 'Content-Type': 'image/png' },
  });
