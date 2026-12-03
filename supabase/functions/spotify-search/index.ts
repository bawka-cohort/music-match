import { createSpotifySearchHandler } from './handler.mjs';

Deno.serve(createSpotifySearchHandler({
  getEnv: (key: string) => Deno.env.get(key)
}));
