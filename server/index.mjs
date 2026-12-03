import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function createSearchHandler({ fetchImpl = fetch, env = process.env } = {}) {
  let token;
  let expires = 0;
  let pendingToken;
  async function accessToken() {
    if (token && Date.now() < expires) return token;
    if (pendingToken) return pendingToken;
    pendingToken = (async () => {
      const response = await fetchImpl('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error('auth');
      const data = await response.json();
      token = data.access_token;
      expires = Date.now() + Math.max(0, data.expires_in - 60) * 1000;
      return token;
    })();
    try { return await pendingToken; } finally { pendingToken = undefined; }
  }
  return async (req, res) => {
    const send = (status, data, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
      res.end(JSON.stringify(data));
    };
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/api/search') return send(404, { error: 'Not found.' });
    if (req.method !== 'GET') return send(405, { error: 'Use GET for search.' }, { Allow: 'GET' });
    const q = url.searchParams.get('q')?.trim();
    if (!q || q.length > 200) return send(400, { error: 'Enter a search between 1 and 200 characters.' });
    if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
      return send(503, { error: 'Spotify search is not configured yet. Add the Spotify app credentials to the server\'s .env file and restart it.' });
    }
    try {
      const params = new URLSearchParams({ q, type: 'track,album', limit: '10', market: env.SPOTIFY_MARKET || 'US' });
      const search = async () => fetchImpl(`https://api.spotify.com/v1/search?${params}`, {
        headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(10000)
      });
      let response = await search();
      if (response.status === 401) { token = undefined; response = await search(); }
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        return send(429, { error: 'Spotify\'s search limit has been reached. Please try again later.' }, retry && /^\d+$/.test(retry) ? { 'Retry-After': retry } : {});
      }
      if (response.status === 403) return send(403, { error: 'Spotify denied catalog access. Check your developer app\'s access and account status.' });
      if (!response.ok) throw new Error('search');
      const data = await response.json();
      const normalize = (item, album = false) => ({
        id: item.id, name: item.name,
        artists: (item.artists || []).map(artist => artist.name).join(', '),
        image: (album ? item.images : item.album?.images)?.[0]?.url || null,
        url: item.external_urls?.spotify || `https://open.spotify.com/${album ? 'album' : 'track'}/${item.id}`,
        detail: album ? `${item.release_date?.slice(0, 4) || ''} · ${item.total_tracks} tracks` : item.album?.name || ''
      });
      send(200, {
        tracks: (data.tracks?.items || []).filter(Boolean).map(item => normalize(item)),
        albums: (data.albums?.items || []).filter(Boolean).map(item => normalize(item, true))
      });
    } catch (error) {
      send(502, { error: error.message === 'auth' ? 'Could not authenticate with Spotify. Check the server\'s Spotify credentials and developer account.' : 'Could not reach Spotify. Please try again shortly.' });
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer(createSearchHandler()).listen(Number(process.env.PORT || 3001), '127.0.0.1', () => {
    console.log(`Music Match API listening on http://127.0.0.1:${process.env.PORT || 3001}`);
  });
}
