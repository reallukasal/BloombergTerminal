# Publishing briefings

Published content lives on the `briefings` branch. The GitHub Pages workflow checks out `main` for application code and that branch for content; if `briefings` does not exist yet, it uses the `briefings/` directory on `main` (which is empty by default).

Add one `.json` file per briefing. A file may contain one briefing object or an array of them. Only these files are published. Use this shape:

```json
{
  "id": "sample-briefing-2026-11-27",
  "title": "A researched title",
  "date": "2026-11-27",
  "symbols": ["AAPL"],
  "text": "The published analysis text.",
  "sources": [
    { "title": "Source title", "url": "https://example.com/source" }
  ]
}
```

The build rejects malformed fields, duplicate IDs, and non-HTTPS source links. It emits `web/dist/briefings.json` as an array sorted newest first. An empty content branch produces an empty array, so example or draft analysis is never published automatically.
