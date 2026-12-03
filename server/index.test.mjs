import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSearchHandler } from './index.mjs';
const env = { SPOTIFY_CLIENT_ID: 'test', SPOTIFY_CLIENT_SECRET: 'secret' };
async function request(handler, url = '/api/search?q=hello') {
  let status, headers, body;
  await handler({ url, method: 'GET' }, { writeHead(s, h) { status = s; headers = h; }, end(b) { body = JSON.parse(b); } });
  return { status, headers, body };
}
test('missing configuration and empty queries do not call Spotify', async () => {
  const handler = createSearchHandler({ env: {}, fetchImpl: () => { throw Error('unexpected call'); } });
  assert.equal((await request(handler)).status, 503);
  assert.equal((await request(handler, '/api/search?q=')).status, 400);
});
test('normalizes songs and albums and reuses server-side tokens', async () => {
  let tokens = 0;
  const handler = createSearchHandler({ env, fetchImpl: async (url, options) => {
    if (url.includes('/api/token')) { tokens++; assert.equal(options.body, 'grant_type=client_credentials'); return Response.json({ access_token: 'token', expires_in: 3600 }); }
    assert.equal(options.headers.Authorization, 'Bearer token');
    assert.equal(new URL(url).searchParams.get('type'), 'track,album');
    return Response.json({ tracks: { items: [{ id: 'a', name: 'Song', artists: [{ name: 'Artist' }], album: { name: 'Album', images: [{ url: 'https://example.com/art.jpg' }] }, external_urls: { spotify: 'https://open.spotify.com/track/a' } }] }, albums: { items: [null, { id: 'b', name: 'Album', artists: [], images: [], release_date: '2026-01-01', total_tracks: 10 }] } });
  } });
  const result = await request(handler);
  assert.equal(result.status, 200);
  assert.equal(result.body.tracks[0].artists, 'Artist');
  assert.equal(result.body.albums[0].detail, '2026 · 10 tracks');
  assert.equal(JSON.stringify(result.body).includes('secret'), false);
  await request(handler);
  assert.equal(tokens, 1);
});
test('refreshes once on 401 and forwards rate limits', async () => {
  let searches = 0, tokens = 0;
  const handler = createSearchHandler({ env, fetchImpl: async url => {
    if (url.includes('/api/token')) { tokens++; return Response.json({ access_token: 'token', expires_in: 3600 }); }
    searches++;
    return new Response('{}', { status: searches === 1 ? 401 : 429, headers: { 'Retry-After': '30' } });
  } });
  const result = await request(handler);
  assert.equal(tokens, 2);
  assert.equal(result.status, 429);
  assert.equal(result.headers['Retry-After'], '30');
});
