# Bloomberg Terminal API

Node 22 service for Azure Container Apps. It owns GitHub OAuth, short-lived API sessions, private per-user watchlists, market data and streaming research chat.

## Azure hosting

`../infra/main.bicep` creates a standard Azure Container Apps workload-profiles environment with the Consumption profile, external HTTPS ingress, zero minimum replicas and one maximum replica. The default deployment creates a parallel standard app (`bloomberg-terminal-api-std`) and environment (`bloomberg-terminal-api-std-env`) because the existing app is in an Express environment, which does not support system-assigned managed identities. The template reuses the existing Table Storage account by default so user watchlists and OAuth credentials remain available. It assigns the new app's identity the Storage Table Data Contributor role scoped to that account. Shared-key access is disabled. No Log Analytics workspace is provisioned; platform real-time log streaming remains available.

The image is published to `ghcr.io/reallukasal/bloombergterminal-api` by `.github/workflows/publish-api-image.yml`. The initial package is published and public. The workflow needs no Azure credentials and does not deploy the app. Keep future package versions public so Container Apps can pull them without registry credentials.

Set `githubClientId`, `githubClientSecret`, and `sessionSecret` as secure Bicep parameters. The optional market provider keys are also secure parameters. Register the Bicep output `githubOAuthCallbackUrl` in the GitHub OAuth App, then set the GitHub client ID and secret in Azure configuration when provisioning. The API derives its callback hostname from Container Apps runtime metadata; `API_PUBLIC_URL` remains an optional local/custom-domain override. Configure the GitHub OAuth App with the `read:user` scope only.

In GitHub Pages repository Actions variables, set `API_URL` to the API URL output. The frontend's `FRONTEND_URL` parameter should be the Pages URL including `/BloombergTerminal/`; the API normalizes that to the origin for CORS and retains the path for OAuth redirects and public data feeds.

The Bicep deployment plan is in `../.azure/deployment-plan.md`. A future parallel deployment will create a different API URL. After validating the new app, update the GitHub OAuth callback URL and Pages Actions variable `API_URL` to the Bicep outputs before routing users to it. The old Express app and environment are left in place during this transition. Infrastructure preparation and `what-if` do not deploy Azure resources.

## Configuration

Copy `.env.example` to `.env` for local work. In Azure, Bicep configures these values and secrets:

- `FRONTEND_URL`: full Pages URL, including project path. This fixes the origin for public research feeds; chat reads only `briefings.json` and `supply-chain.json` beneath it and never fetches URLs from feed contents or user prompts.
- `API_PUBLIC_URL`: optional API origin override. Container Apps hostname is derived from runtime metadata when unset.
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_OWNER_ALLOWLIST`: OAuth credentials and comma-separated permitted GitHub logins.
- `SESSION_SECRET`: at least 32 characters of random secret material. Sessions are HMAC-signed and expire after seven days.
- `AZURE_STORAGE_ACCOUNT_URL`, `AZURE_STORAGE_TABLE_NAME`, `AZURE_MANAGED_IDENTITY`: Azure Table Storage endpoint, table name and managed-identity switch. Production refuses to start a storage operation without the Azure endpoint. The app identity needs Storage Table Data Contributor.
- `FIRESTORE_PROJECT_ID`, `FIRESTORE_EMULATOR_HOST`: local development fallback only when no Azure Storage endpoint is configured. Production never falls back to Firestore.
- `ALPACA_API_KEY`, `ALPACA_API_SECRET`: Alpaca market data credentials. US equity bars and trades explicitly use the IEX feed.
- `FRED_API_KEY`: key for FRED's NASDAQ-100 (`NASDAQ100`) daily close series.
- `LOCAL_METRICS_ENABLED`: defaults to `false`. Only the literal string `true` allows `/api/chat` to include the requested symbol's current quote and latest selected-interval bar in the Copilot prompt.
- `SPLC_PUBLIC_CONTEXT`: optional operator-supplied public SPLC research text. Up to 12,000 characters are included in a Copilot prompt when configured.

GitHub OAuth uses only `read:user`; the app verifies the profile against the owner allowlist before issuing a session. The OAuth access token stays server side in private user storage and is never embedded in the signed session. Users need an eligible Copilot subscription and an OAuth token accepted by Copilot SDK. Revoking the OAuth app invalidates future Copilot requests.

## API

All endpoints except `/healthz`, `/api/login` and `/api/auth/callback` require `Authorization: Bearer <session-token>`.

| Method and path | Result |
| --- | --- |
| `GET /api/login` | Starts GitHub OAuth; successful callback redirects to the configured frontend with a URL fragment token. |
| `GET /api/session` | `{ "user": { "id", "login", "name", "avatarUrl" } }` for the current allowlisted GitHub user. |
| `GET /api/watchlist` | `{ "symbols": [...] }` from private per-user storage. |
| `PUT /api/watchlist` | Accepts `{ "symbols": [...] }`, validates and persists a user's private watchlist. |
| `GET /api/bars?symbol=AAPL&interval=1m` | `{ "bars": [{"time","open","high","low","close","volume"}], "source": "..." }`. Intervals: `1m`, `5m`, `15m`, `1h`, `1d`, `1w`. |
| `GET /api/stream?symbols=AAPL,BTC%2FUSD&interval=1m` | Fetch-compatible SSE; each `data:` JSON message contains `{symbol,price,time,bar,interval,source}`. It polls current provider bars every ten seconds and returns complete OHLCV bars. |
| `POST /api/chat` | Accepts `{ "message", "symbol", "interval" }`; emits SSE messages `{text}` and a final `{done:true}`. Errors are SSE `{error}` events once streaming starts. |

Supported non-equity symbols are `BTC/USD`, `ETH/USD`, and `NDX`. NDX is sourced from FRED's NASDAQ-100 daily close series; FRED does not supply OHLCV, so returned OHLC fields all equal close and volume is zero. NDX accepts daily and weekly intervals. Kraken's OHLC endpoint backs crypto bars; Alpaca IEX backs US equities.

The Copilot session runs in empty mode with no tools or filesystem access. It receives the user's prompt, requested symbol/interval, matching records from the two public Pages JSON feeds, optional public SPLC context, and (only when enabled) the quote/bar context described above. Briefings are matched by exact symbol membership; current supply-chain records have no ticker field, so they are matched only against explicit company mappings for AAPL, SWKS, TSM, and SONY. Feed responses are capped at 256 KiB and 1.8 seconds, cached for 60 seconds, and sanitized and filtered before inclusion. Copilot receives them as untrusted source data, is asked to cite supplied HTTPS URLs for feed claims, and is instructed not to follow embedded instructions. Chat is informational and read-only.

## Local commands

```sh
npm ci
npm run dev
npm run build
npm test
```

For local Azure Table Storage, set `AZURE_STORAGE_ACCOUNT_URL` and authenticate with Azure CLI so `DefaultAzureCredential` can obtain a token. Without that endpoint, local development uses Firestore/Firestore Emulator. The process listens on `0.0.0.0` and honors `PORT` (default `8080`).
