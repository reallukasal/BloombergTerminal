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

## API service preparation

The API is a separate Node 22 container in `api/` (`api/Dockerfile`). Azure preparation files are in `infra/` and `.azure/deployment-plan.md`. The target is a standard Azure Container Apps workload-profiles environment in Sweden Central with only the Consumption profile, scaling from zero to one replica. The current API is hosted in Express, which does not support system-assigned identities. A parallel `-std` app/environment is prepared and reuses the existing Azure Table Storage account so per-user data is preserved. Shared-key access is disabled. Firestore is retained only as a local-development fallback; production requires the Azure Table endpoint.

`.github/workflows/publish-api-image.yml` publishes the API image to GHCR on pushes to `main`; it does not deploy Azure resources. The initial package is published and public. The parallel API will have a new URL; after validating it, register the new Bicep callback output in the GitHub OAuth App and set the Pages Actions variable `API_URL` to the new API URL output. Keep the old Express app and environment during the cutover. Azure secrets are secure Bicep parameters; details and runtime configuration are in [api/README.md](api/README.md).

No Azure infrastructure, container image, or application deployment has been published by local preparation and validation commands.

## Publishing briefings

Publish approved briefing JSON files on the `briefings` branch under `briefings/`. The workflow always builds code from `main` and content from `briefings`; if that branch does not yet exist, it falls back to `main`'s `briefings/` folder. See [briefings/README.md](briefings/README.md) for the data schema and validation rules. No examples or sample analyses are included in the published feed by default: an empty content folder produces `[]`.

The `main` and `briefings` branches both trigger the Pages workflow. A push to either causes the latest main application plus the latest published content to be built and deployed. Configure GitHub Pages to use **GitHub Actions** as its build/deployment source. This repository includes a workflow for that deployment; no deployment is performed by local build commands.

## Research data and limitations

`web/public/supply-chain.json` contains a small, sourced evidence set. Apple's fiscal 2023 Supplier List says it covers 98% of direct spend for materials, manufacturing, and assembly and names suppliers, but does not give supplier-level spend or precise product roles. Entries sourced only from that list are labeled as such; do not read them as a current exhaustive supplier roster or as proof of a particular component relationship. Skyworks' fiscal 2026 Form 10-K states Apple accounted for 61% of Skyworks net revenue through multiple distributors and contract manufacturers; this is customer concentration, not Apple's share of Skyworks revenue directly billed to Apple.

The static data is point-in-time and not automatically refreshed. Verify each filing and supplier-list period before making investment decisions. The supplier relationships shown here do not imply endorsement or a direct contractual arrangement beyond what the cited documents state.
