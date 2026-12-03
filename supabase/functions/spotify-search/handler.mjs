/** Portable Fetch handler: runs on Supabase Edge and in Node-based unit tests. */
export function createSpotifySearchHandler({ getEnv, fetchImpl = fetch }) {
  let token;
  let expires = 0;
  let pendingToken;

  async function accessToken() {
    if (token && Date.now() < expires) return token;
    if (pendingToken) return pendingToken;

    pendingToken = (async () => {
      const credentials = `${getEnv('SPOTIFY_CLIENT_ID')}:${getEnv('SPOTIFY_CLIENT_SECRET')}`;
      const bytes = new TextEncoder().encode(credentials);
      const encoded = btoa(String.fromCharCode(...bytes));
      const response = await fetchImpl('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${encoded}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(10000)
      });

      if (!response.ok) throw new Error('auth');
      const data = await response.json();
      if (!data.access_token) throw new Error('auth');
      token = data.access_token;
      expires = Date.now() + Math.max(0, data.expires_in - 60) * 1000;
      return token;
    })();

    try {
      return await pendingToken;
    } finally {
      pendingToken = undefined;
    }
  }

  return async (request) => {
    const origin = request.headers.get('Origin');
    const allowedOrigins = (getEnv('APP_ORIGINS') || 'http://localhost:4200,https://bawka-cohort.github.io')
      .split(',').map(value => value.trim()).filter(Boolean);
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Expose-Headers': 'Retry-After',
      Vary: 'Origin'
    };

    if (origin && allowedOrigins.includes(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
    }

    const send = (status, data, extra = {}) => new Response(JSON.stringify(data), {
      status,
      headers: { ...headers, ...extra }
    });

    if (origin && !allowedOrigins.includes(origin)) {
      return send(403, { error: 'This website is not allowed to use Spotify search.' });
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'GET') return send(405, { error: 'Use GET for search.' }, { Allow: 'GET, OPTIONS' });

    const query = new URL(request.url).searchParams.get('q')?.trim();
    if (!query || query.length > 200) {
      return send(400, { error: 'Enter a search between 1 and 200 characters.' });
    }
    if (!getEnv('SPOTIFY_CLIENT_ID') || !getEnv('SPOTIFY_CLIENT_SECRET')) {
      return send(503, { error: 'Spotify search is not configured. Add the Spotify credentials to Supabase Edge Function secrets.' });
    }

    try {
      const params = new URLSearchParams({
        q: query,
        type: 'track,album',
        limit: '10',
        market: getEnv('SPOTIFY_MARKET') || 'US'
      });
      const search = async () => fetchImpl(`https://api.spotify.com/v1/search?${params}`, {
        headers: { Authorization: `Bearer ${await accessToken()}` },
        signal: AbortSignal.timeout(10000)
      });

      let response = await search();
      if (response.status === 401) {
        token = undefined;
        response = await search();
      }
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        return send(429, { error: 'Spotify search is busy. Please try again later.' },
          retry && /^\d+$/.test(retry) ? { 'Retry-After': retry } : {});
      }
      if (response.status === 403) {
        return send(403, { error: 'Spotify denied catalog access. Check your Spotify developer account and app access.' });
      }
      if (!response.ok) throw new Error('search');

      const data = await response.json();
      const normalize = (item, album = false) => ({
        id: item.id,
        name: item.name,
        artists: (item.artists || []).map(artist => artist.name).join(', '),
        image: (album ? item.images : item.album?.images)?.[0]?.url || null,
        url: item.external_urls?.spotify || `https://open.spotify.com/${album ? 'album' : 'track'}/${item.id}`,
        detail: album
          ? `${item.release_date?.slice(0, 4) || ''} - ${item.total_tracks} tracks`
          : item.album?.name || ''
      });

      return send(200, {
        tracks: (data.tracks?.items || []).filter(Boolean).map(item => normalize(item)),
        albums: (data.albums?.items || []).filter(Boolean).map(item => normalize(item, true))
      });
    } catch (error) {
      return send(502, {
        error: error instanceof Error && error.message === 'auth'
          ? 'Could not authenticate with Spotify. Check your Supabase Spotify secrets.'
          : 'Could not reach Spotify. Please try again shortly.'
      });
    }
  };
}
