# Music Match

Angular profile editor with a 3x3 grid of favorite songs. Spotify catalog search runs in a Supabase Edge Function, so the frontend can be hosted as static files. No separate Node server is needed in production or for frontend development. Node 24 is recommended for build tools and tests.

## 1. Configure the Angular app

Add your project URL to the existing local `.env` file:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

`npm start` and `npm run build` generate the frontend configuration. Only `SUPABASE_URL` is currently emitted. Spotify secrets and all other environment variables are excluded. The publishable key is reserved for the future authentication integration and is not needed for public catalog search.

Keep `.env` out of Git. Existing Spotify credentials there can be removed after adding them to Supabase secrets. The configuration generator never copies them into the browser bundle.

## 2. Add Spotify secrets in Supabase

In your Supabase project, open **Edge Functions > Secrets** and add:

- `SPOTIFY_CLIENT_ID`: your Spotify app Client ID
- `SPOTIFY_CLIENT_SECRET`: your Spotify app Client Secret
- `SPOTIFY_MARKET`: `US` (optional)
- `APP_ORIGINS`: `http://localhost:4200,https://bawka-cohort.github.io`

Origins contain protocol and hostname, with no trailing slash or repository path. Add any custom frontend domain to this comma-separated list. These secrets are separate from local `.env` and GitHub build variables.

## 3. Deploy the Edge Function

From the project directory, run:

```powershell
npx supabase login
npx supabase functions deploy spotify-search --project-ref YOUR_PROJECT_REF --use-api
```

The CLI can prompt to install on first use. Sign in through the browser when requested. Replace `YOUR_PROJECT_REF` with the identifier before `.supabase.co` in your project URL. `--use-api` bundles in the cloud without requiring Docker.

The repository's `supabase/config.toml` sets `verify_jwt = false` for this function because catalog search remains public and Google login is not implemented yet. CORS restricts browser origins; it does not authenticate requests or prevent non-browser callers. Before a broad public launch, add shared rate limiting or require verified user sessions to protect the Spotify quota. The function never returns Spotify tokens or secrets.

The deployed endpoint is:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/spotify-search?q=radiohead
```

Test this URL directly or search in the app. Missing secrets, Spotify access errors, and rate limits return JSON errors. If the browser cannot connect, confirm the function is deployed and `APP_ORIGINS` includes the frontend's exact origin.

## 4. Run locally

```powershell
npm install
npm start
```

Open http://localhost:4200. Searches use the deployed Supabase function. You no longer run `npm run start:api`. Restart `npm start` after changing `.env`.

## 5. Build static hosting output

```powershell
npm run build
```

Upload `dist/music-match/browser` to a static host. Set `SUPABASE_URL` in the host's build environment when it does not have your local `.env`.

For the repository's default GitHub Pages URL, build with:

```powershell
npm run build -- --base-href /music-match/
```

If using GitHub Actions, configure a repository variable named `SUPABASE_URL` and pass it into the build environment. Do not add Spotify credentials to the frontend build. GitHub Pages publishing is not configured by this migration.

When Google login is implemented, add the deployed frontend URL (including `/music-match/` on GitHub Pages) to Supabase Auth redirect settings. The Google OAuth callback remains the Supabase Auth callback, not the search function URL.

## Verification

```powershell
npm test -- --watch=false
npm run test:edge
npm run build
```

Edge tests run the same Fetch handler with mocked Spotify responses. Live Supabase/Deno deployment and Spotify verification require your project login and secrets.

## Current scope

Name, bio, and nine songs still save in this browser. Supabase Google login and database profile saving remain the next implementation step; configuring Google in the dashboard alone does not connect the Angular UI.
