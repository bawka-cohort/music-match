# Music Match

Angular catalog search for Spotify songs and albums, with a small Node backend. No Spotify login is required for visitors. Requires Node 22.9+ (Node 24 recommended).

## Local setup

1. Install dependencies with `npm install`.
2. Create a Web API app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). The app owner needs Spotify Premium under current development-mode requirements.
3. Copy `.env.example` to `.env` and replace `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` with the app credentials. Never put the secret in Angular code or commit `.env`.
4. Run `npm run start:api` in one terminal.
5. Run `npm start` in another terminal, then open http://localhost:4200.

Search by song, album, or artist, and use All / Songs / Albums to filter results. Each search returns up to 10 items of each type. Results link to Spotify; this app does not stream audio or import listening history. `SPOTIFY_MARKET` defaults to `US`.

The backend uses Spotifys Client Credentials flow, caches the access token until shortly before expiration, retries once after an expired token, and reports missing configuration, denied access, and quota limits. Credentials never go to the browser.

## Verification

- `npm run build`
- `npm test -- --watch=false`
- `npm run test:api`

API tests use mocked Spotify responses. Live catalog verification requires valid credentials and network access.

For production, host the Node API behind the same origin at `/api`, configure server-side environment variables, and serve `dist/music-match/browser` as the frontend. The Angular development proxy is for local use only. Add appropriate public API rate limiting before opening this endpoint to a wide audience.

If search returns HTML instead of JSON, restart the Angular dev server to reload the proxy. Both npm start and ng serve forward /api/** to the API. Keep npm run start:api running in a separate terminal.
