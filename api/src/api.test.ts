import test from "node:test";
import assert from "node:assert/strict";
import { issueSession, isAllowlisted, readSession } from "./auth.js";
import { getBars, getLatestBars, isSupportedSymbol, latestPrice, normalizeInterval } from "./market.js";
import { getMarketNews } from "./marketNews.js";
import { getPublicResearchContext, selectSymbolResearch } from "./publicResearch.js";

test("signed sessions verify and reject modified credentials", () => {
  process.env.SESSION_SECRET = "test-secret-that-is-long-enough-32-bytes";
  const token = issueSession({ id: "42", login: "terminal-owner" });
  assert.equal(readSession(token)?.login, "terminal-owner");
  assert.equal(readSession(`${token}x`), null);
  assert.equal(readSession("not-a-token"), null);
  process.env.GITHUB_OWNER_ALLOWLIST = "terminal-owner,other-owner";
  assert.equal(isAllowlisted("TERMINAL-OWNER"), true);
  assert.equal(isAllowlisted("unrelated-user"), false);
});

test("market symbols and intervals are bounded to supported chart inputs", () => {
  for (const value of ["1m", "5m", "15m", "1h", "1d", "1w"]) assert.equal(normalizeInterval(value), value);
  assert.throws(() => normalizeInterval("2m"));
  assert.throws(() => normalizeInterval("toString"));
  assert.throws(() => normalizeInterval("constructor"));
  assert.equal(isSupportedSymbol("BTC/USD"), true);
  assert.equal(isSupportedSymbol("NDX"), true);
  assert.equal(isSupportedSymbol("AAPL"), true);
  assert.equal(isSupportedSymbol("../../etc/passwd"), false);
});

test("latest Alpaca bars retain one newest bar for each requested symbol", async () => {
  process.env.ALPACA_API_KEY = "test-key";
  process.env.ALPACA_API_SECRET = "test-secret";
  const originalFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = async (input, _init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const symbol = url.searchParams.get("symbols")!;
    requested.push(symbol);
    const bars = { [symbol]: [{ t: "2026-11-27T10:00:00Z", o: 10, h: 12, l: 9, c: 11, v: 123 }] };
    return new Response(JSON.stringify({ bars }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const bars = await getLatestBars(["AAPL", "MSFT"], "1m");
    assert.deepEqual(requested.sort(), ["AAPL", "MSFT"]);
    assert.equal(bars.AAPL.bar.close, 11);
    assert.equal(bars.MSFT.bar.volume, 123);
    assert.equal(bars.AAPL.source, "Alpaca IEX");
  } finally { globalThis.fetch = originalFetch; }
});

test("historical Alpaca bars request newest-first and return chart bars oldest-first", async () => {
  process.env.ALPACA_API_KEY = "test-key";
  process.env.ALPACA_API_SECRET = "test-secret";
  const originalFetch = globalThis.fetch;
  let requestUrl = "";
  globalThis.fetch = async input => {
    requestUrl = typeof input === "string" || input instanceof URL ? String(input) : input.url;
    return new Response(JSON.stringify({ bars: [
      { t: "2026-11-27T11:00:00Z", o: 2, h: 2, l: 2, c: 2, v: 2 },
      { t: "2026-11-27T10:00:00Z", o: 1, h: 1, l: 1, c: 1, v: 1 }
    ] }), { status: 200 });
  };
  try {
    const result = await getBars("AAPL", "1m");
    assert.equal(new URL(requestUrl).searchParams.get("sort"), "desc");
    assert.equal(result.bars[0].close, 1);
    assert.equal(result.bars.at(-1)?.close, 2);
  } finally { globalThis.fetch = originalFetch; }
});

test("Kraken crypto quote uses the latest trade timestamp and bypasses caches", async () => {
  const originalFetch = globalThis.fetch;
  const tradeTime = Math.floor(Date.now() / 1000) - 2;
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = async (input, init) => {
    request = { url: typeof input === "string" || input instanceof URL ? String(input) : input.url, init };
    return new Response(JSON.stringify({ error: [], result: { XBTUSD: [["93421.5", "0.002", String(tradeTime), "b", "l", ""]], last: "123" } }), { status: 200 });
  };
  try {
    const quote = await latestPrice("BTC/USD");
    assert.equal(quote.price, 93421.5);
    assert.equal(quote.time, new Date(tradeTime * 1000).toISOString());
    assert.equal(quote.source, "Kraken Spot Trades");
    assert.equal(quote.stale, false);
    assert.match(request!.url, /\/Trades\?pair=XBTUSD&count=1$/);
    assert.equal(request!.init?.cache, "no-store");
    assert.equal(new Headers(request!.init?.headers).get("cache-control"), "no-cache");
  } finally { globalThis.fetch = originalFetch; }
});

test("Kraken quote reports stale upstream trade time rather than inventing a current quote time", async () => {
  const originalFetch = globalThis.fetch;
  const tradeTime = Math.floor(Date.now() / 1000) - 120;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: [], result: { XBTUSD: [["93421.5", "0.002", String(tradeTime), "b", "l", ""]], last: "123" } }), { status: 200 });
  try {
    const quote = await latestPrice("BTC/USD");
    assert.equal(quote.time, new Date(tradeTime * 1000).toISOString());
    assert.ok(quote.ageSeconds! >= 120);
    assert.equal(quote.stale, true);
  } finally { globalThis.fetch = originalFetch; }
});

test("missing Alpaca credentials do not block independent NDX bars", async () => {
  delete process.env.ALPACA_API_KEY;
  delete process.env.ALPACA_API_SECRET;
  process.env.FRED_API_KEY = "test-fred-key";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ observations: [{ date: "2026-11-26", value: "12345.67" }] }), { status: 200 });
  try {
    const result = await getLatestBars(["AAPL", "NDX"], "1d");
    assert.equal(result.AAPL, undefined);
    assert.equal(result.NDX.bar.close, 12345.67);
  } finally { globalThis.fetch = originalFetch; }
});

test("Pages research filters briefing symbols exactly and maps only explicit supply-chain entities", () => {
  const briefing = (id: string, symbols: string[]) => ({ id, title: id, date: "2026-11-27", symbols, text: "Public report.", sources: [{ title: "Report", url: "https://example.com/report" }] });
  const records = [
    { supplier: "Skyworks Solutions Incorporated", customer: "Apple Inc.", role: "Apple supplier", period: "FY2026", metric: "Customer concentration context.", source: { title: "10-K", url: "https://sec.gov/report" } },
    { supplier: "Unrelated Company", customer: "Other Customer", role: "Other", period: "FY2026", metric: "No match.", source: { title: "Other", url: "https://example.com/other" } }
  ];
  const apple = selectSymbolResearch("AAPL", [briefing("exact", ["AAPL"]), briefing("prefix", ["AAPLX"])], records);
  assert.deepEqual(apple.briefings.map(item => item.id), ["exact"]);
  assert.equal(apple.supplyChain.length, 1);
  const skyworks = selectSymbolResearch("SWKS", [], records);
  assert.equal(skyworks.supplyChain.length, 1);
  assert.equal(selectSymbolResearch("MSFT", [], records).supplyChain.length, 0);
});

test("Copilot research fetches only fixed JSON feeds under the configured Pages path", async () => {
  process.env.FRONTEND_URL = "https://owner.github.io/BloombergTerminal/";
  const originalFetch = globalThis.fetch;
  const fetched: string[] = [];
  globalThis.fetch = async input => {
    const url = typeof input === "string" || input instanceof URL ? String(input) : input.url;
    fetched.push(url);
    const body = url.endsWith("briefings.json")
      ? [{ id: "aapl-update", title: "Apple note", date: "2026-11-27", symbols: ["AAPL"], text: "A public update.", sources: [{ title: "Company filing", url: "https://example.com/filing" }] }]
      : [{ supplier: "Skyworks Solutions Incorporated", customer: "Apple Inc.", role: "Apple supplier", period: "FY2026", metric: "61% customer revenue concentration.", source: { title: "10-K", url: "https://sec.gov/report" } }];
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const context = await getPublicResearchContext("AAPL");
    assert.deepEqual(fetched.sort(), [
      "https://owner.github.io/BloombergTerminal/briefings.json",
      "https://owner.github.io/BloombergTerminal/supply-chain.json"
    ]);
    assert.match(context, /Company filing/);
    assert.ok(context.includes("https://example.com/filing"));
    assert.match(context, /Skyworks Solutions Incorporated/);
    assert.doesNotMatch(context, /Unrelated/);
  } finally { globalThis.fetch = originalFetch; }
});

test("market news requests the provider symbol and returns only newest valid headlines", async () => {
  process.env.ALPACA_API_KEY = "test-key";
  process.env.ALPACA_API_SECRET = "test-secret";
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++;
    const request = new URL(String(input));
    assert.equal(request.origin, "https://data.alpaca.markets");
    assert.equal(request.searchParams.get("symbols"), "BTCUSD");
    assert.equal(request.searchParams.get("include_content"), "false");
    assert.equal(new Headers(init?.headers).get("APCA-API-KEY-ID"), "test-key");
    return Response.json({ news: [
      { headline: "Older", created_at: "2026-11-27T08:00:00Z", url: "https://example.com/older", source: "Example" },
      { headline: "Invalid", created_at: "2026-11-27T09:00:00Z", url: "ftp://example.com" },
      { headline: "Newer", created_at: "2026-11-28T08:00:00Z", url: "https://example.com/newer", content: "Publisher content" },
    ] });
  };
  try {
    const items = await getMarketNews("BTC/USD");
    assert.deepEqual(items.map(({ headline }) => headline), ["Newer", "Older"]);
    assert.deepEqual(Object.keys(items[0]).sort(), ["headline", "publishedAt", "source", "url"]);
    assert.deepEqual(await getMarketNews("BTC/USD"), items);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
