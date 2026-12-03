import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpotifySearchHandler } from '../functions/spotify-search/handler.mjs';

const env = { SPOTIFY_CLIENT_ID: 'test-id', SPOTIFY_CLIENT_SECRET: 'test-secret' };
const request = (query = 'hello', options = {}) => new Request(
  `https://example.supabase.co/functions/v1/spotify-search?q=${encodeURIComponent(query)}`,
  { headers: { Origin: 'http://localhost:4200' }, ...options }
);
const createHandler = (fetchImpl, settings = env) => createSpotifySearchHandler({
  getEnv: key => settings[key], fetchImpl
});

test('preflight succeeds, disallowed origins are rejected, and no secrets are needed for OPTIONS', async () => {
  const handler = createHandler(() => { throw Error('Unexpected fetch'); }, {});
  const preflight = await handler(request('', { method: 'OPTIONS' }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'http://localhost:4200');
  const blocked = await handler(request('hello', { headers: { Origin: 'https://other.example' } }));
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.has('Access-Control-Allow-Origin'), false);
});

test('validates queries and reports missing secrets without contacting Spotify', async () => {
  const handler = createHandler(() => { throw Error('Unexpected fetch'); }, {});
  assert.equal((await handler(request(''))).status, 400);
  assert.equal((await handler(request('x'.repeat(201)))).status, 400);
  assert.equal((await handler(request())).status, 503);
  assert.equal((await handler(request('hello', { method: 'POST' }))).status, 405);
});

test('normalizes songs and albums and reuses the token', async () => {
  let tokens = 0;
  const handler = createHandler(async (url, options) => {
    if (url.includes('/api/token')) {
      tokens++;
      assert.equal(options.body, 'grant_type=client_credentials');
      return Response.json({ access_token: 'private-token', expires_in: 3600 });
    }
    assert.equal(options.headers.Authorization, 'Bearer private-token');
    assert.equal(new URL(url).searchParams.get('type'), 'track,album');
    return Response.json({
      tracks: { items: [{ id: 'a', name: 'Song', artists: [{ name: 'Artist' }], album: { name: 'Album', images: [{ url: 'https://example.com/art.jpg' }] } }] },
      albums: { items: [null, { id: 'b', name: 'Album', artists: [], images: [], release_date: '2026-01-01', total_tracks: 9 }] }
    });
  });
  const result = await handler(request());
  const data = await result.json();
  assert.equal(result.status, 200);
  assert.equal(data.tracks[0].artists, 'Artist');
  assert.equal(data.albums[0].detail, '2026 - 9 tracks');
  assert.equal(JSON.stringify(data).includes('private-token'), false);
  assert.equal(JSON.stringify(data).includes('test-secret'), false);
  await handler(request());
  assert.equal(tokens, 1);
});

test('retries expired tokens once and forwards rate limits with CORS headers', async () => {
  let searches = 0;
  let tokens = 0;
  const handler = createHandler(async url => {
    if (url.includes('/api/token')) {
      tokens++;
      return Response.json({ access_token: 'token', expires_in: 3600 });
    }
    searches++;
    return new Response('{}', { status: searches === 1 ? 401 : 429, headers: { 'Retry-After': '30' } });
  });
  const response = await handler(request());
  assert.equal(tokens, 2);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '30');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'http://localhost:4200');
});
