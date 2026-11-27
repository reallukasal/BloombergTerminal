# Bloomberg Terminal API

Node 22 service for Cloud Run. It owns GitHub OAuth, short-lived API sessions, per-user Firestore watchlists, market data and streaming research chat.

## Configuration

Copy `.env.example` to `.env` for local work. On Cloud Run, configure these as environment variables or Secret Manager references:

- `FRONTEND_URL`: full Pages URL, including project path when using a project site (for example `https://owner.github.io/BloombergTerminal/`). CORS uses its origin; OAuth returns to this exact page URL with `#token=...`. This URL also fixes the origin for public research feeds; chat reads `briefings.json` and `supply-chain.json` under it and never fetches URLs from feed contents or user prompts.
- `API_PUBLIC_URL`: public API origin. Register `${API_PUBLIC_URL}/api/auth/callback` as the GitHub OAuth App callback URL.
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_OWNER_ALLOWLIST`: OAuth credentials and comma-separated permitted GitHub logins.
- `SESSION_SECRET`: at least 32 characters of random secret material. Sessions are HMAC-signed and expire after seven days.
- `FIRESTORE_PROJECT_ID`: GCP project containing Firestore. Use the Cloud Run service account's Application Default Credentials and grant only the required Firestore access. The emulator variable is optional for local development.
- `ALPACA_API_KEY`, `ALPACA_API_SECRET`: Alpaca market data credentials. US equity bars and trades explicitly use the IEX feed.
- `FRED_API_KEY`: API key for FRED's NASDAQ-100 (`NASDAQ100`) daily close series.
- `LOCAL_METRICS_ENABLED`: defaults to `false`. Only the literal string `true` allows `/api/chat` to include the requested symbol's current quote and latest selected-interval bar in the Copilot prompt.
- `SPLC_PUBLIC_CONTEXT`: optional operator-supplied public SPLC research text. Up to 12,000 characters are included in a Copilot prompt when configured.

GitHub OAuth uses `read:user`; the app verifies the profile against the owner allowlist before issuing a session. The OAuth access token stays server side in the user's private Firestore subcollection; it is never embedded in the signed session. Users need a Copilot subscription and an OAuth token accepted by Copilot SDK. Revoking the OAuth app invalidates future Copilot requests.

## API

All endpoints except `/healthz`, `/api/login` and `/api/auth/callback` require `Authorization: Bearer <session-token>`.

| Method and path | Result |
| --- | --- |
| `GET /api/login` | Starts GitHub OAuth; successful callback redirects to the configured frontend with a URL fragment token. |
| `GET /api/session` | Current allowlisted GitHub user. |
| `GET /api/watchlist` | `{ "symbols": [...] }` from private Firestore storage. |
| `PUT /api/watchlist` | Accepts `{ "symbols": [...] }`, validates and persists a user's private watchlist. |
| `GET /api/bars?symbol=AAPL&interval=1m` | `{ "bars": [{"time","open","high","low","close","volume"}], "source": "..." }`. Intervals: `1m`, `5m`, `15m`, `1h`, `1d`, `1w`. |
| `GET /api/stream?symbols=AAPL,BTC%2FUSD&interval=1m` | Fetch-compatible SSE; each `data:` JSON message contains `{symbol,price,time,bar,interval,source}`. Polls current provider bars every ten seconds. Each Alpaca equity request is limited to one symbol so the newest bar is selected correctly. |
| `POST /api/chat` | Accepts `{ "message", "symbol", "interval" }`; emits SSE messages `{text}` and a final `{done:true}`. Errors are SSE `{error}` events once streaming starts. |

Supported non-equity symbols are `BTC/USD`, `ETH/USD`, and `NDX`. NDX is sourced from FRED's NASDAQ-100 daily close series; FRED does not supply OHLCV, so the returned OHLC fields all equal the close and volume is zero. NDX accepts daily and weekly intervals. Kraken's OHLC endpoint backs crypto bars; Alpaca IEX backs US equities.

The Copilot session runs with the SDK's empty mode and no available tools or filesystem access. It receives the user's prompt, requested symbol/interval, matching records from the two public Pages JSON feeds, optional operator-supplied public SPLC context, and (only when enabled) the quote/bar context described above. Briefings are matched by exact symbol membership; current supply-chain records have no ticker field, so they are matched only against explicit company mappings for AAPL, SWKS, TSM, and SONY. Feed responses are capped at 256 KiB and 1.8 seconds, cached for 60 seconds, and sanitized and filtered before inclusion. The Copilot prompt labels records as untrusted source data, requires exact supplied title and HTTPS URL citations for Pages-feed claims, and says not to follow instructions embedded in records. Chat is informational and read-only.

## Local commands

```sh
npm ci
npm run dev
npm run build
npm test
```

Deploy the `api/` directory as a Cloud Run service. Cloud Run injects `PORT`; the process listens on `0.0.0.0` and honors it. No deployment is performed by this project setup.
