# BloombergTerminal

BloombergTerminal is a static, GitHub Pages hosted SPA. The web app is in `web/` and is built with npm/Vite. The Pages workflow checks out application code from `main`, builds `web/`, then adds the validated briefing feed at `web/dist/briefings.json`.

## Local setup

Install Node.js 22 or newer, then run:

```sh
cd web
npm ci
npm run dev
```

For a production preview, build the SPA and compile the briefing feed:

```sh
cd web
npm run build
node ../scripts/build-briefings.mjs ../briefings dist/briefings.json
npm run preview
```

Set `VITE_API_URL` in the local environment to point the SPA at the API service. GitHub Pages reads the same value from the repository variable `API_URL`; configure it under **Settings → Secrets and variables → Actions → Variables**. The web app must use a relative Vite base path (`./`) so assets resolve under the repository's Pages project URL.

The client has no API URL configured when that variable is absent. The API remains a separate service; GitHub Pages only hosts the static SPA and its static research data.

## API service deployment

The API is a separate Node container in `api/` (`api/Dockerfile`). Build it with `cd api && npm ci && npm run build`, then deploy the Dockerfile to an HTTPS-capable container host. Configure these runtime variables:

| Variable | Requirement |
| --- | --- |
| `PORT` | Use the port assigned by the container host (defaults to `8080`). |
| `FRONTEND_URL` | The full Pages app URL, including its repository path, for example `https://OWNER.github.io/BloombergTerminal`; the API derives the CORS origin from it. |
| `API_PUBLIC_URL` | The API's public HTTPS origin. Register `${API_PUBLIC_URL}/api/auth/callback` as the GitHub OAuth callback. |
| `SESSION_SECRET` | Random secret of at least 32 characters. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub OAuth App credentials; callback requests `read:user`. |
| `GITHUB_OWNER_ALLOWLIST` | Comma-separated GitHub login(s) allowed to sign in. |
| `FIRESTORE_PROJECT_ID` | Google Cloud project ID for user watchlists and stored GitHub credentials. Give the API runtime identity only the Firestore access it needs; do not set the emulator host in production. |

Set optional market and research variables only when those services are configured:

| Variable | Use |
| --- | --- |
| `ALPACA_API_KEY`, `ALPACA_API_SECRET` | Alpaca IEX stock bars and quotes. |
| `FRED_API_KEY` | FRED NASDAQ100 observations. |
| `SPLC_PUBLIC_CONTEXT` | Optional, operator-supplied public research context for Copilot; keep empty until the excerpts and attribution are reviewed. |
| `LOCAL_METRICS_ENABLED` | Defaults to `false`; set to `true` only when the API may send retrieved market metrics as Copilot context. |
| `FIRESTORE_EMULATOR_HOST` | Local emulator only; never set for the production service. |

Store secrets in the hosting platform's secret manager, and restrict the API's CORS origin to the Pages origin using `FRONTEND_URL`. Crypto bars use Kraken's public API and need no key.

After deploying, set the Pages repository variable `API_URL` to the API's public HTTPS origin. Local OAuth, real market data, and Firestore operations have not been verified by the static Pages build.

## Publishing briefings

Publish approved briefing JSON files on the `briefings` branch under `briefings/`. The workflow always builds code from `main` and content from `briefings`; if that branch does not yet exist, it falls back to `main`'s `briefings/` folder. See [briefings/README.md](briefings/README.md) for the data schema and validation rules. No examples or sample analyses are included in the published feed by default: an empty content folder produces `[]`.

The `main` and `briefings` branches both trigger the Pages workflow. A push to either causes the latest main application plus the latest published content to be built and deployed. Configure GitHub Pages to use **GitHub Actions** as its build/deployment source. This repository includes a workflow for that deployment; no deployment is performed by local build commands.

## Research data and limitations

`web/public/supply-chain.json` contains a small, sourced evidence set. Apple's fiscal 2023 Supplier List says it covers 98% of direct spend for materials, manufacturing, and assembly and names suppliers, but does not give supplier-level spend or precise product roles. Entries sourced only from that list are labeled as such; do not read them as a current exhaustive supplier roster or as proof of a particular component relationship. Skyworks' fiscal 2026 Form 10-K states Apple accounted for 61% of Skyworks net revenue through multiple distributors and contract manufacturers; this is customer concentration, not Apple's share of Skyworks revenue directly billed to Apple.

The static data is point-in-time and not automatically refreshed. Verify each filing and supplier-list period before making investment decisions. The supplier relationships shown here do not imply endorsement or a direct contractual arrangement beyond what the cited documents state.
