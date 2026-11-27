import type { Bar, Interval } from "./types.js";

const alpacaBase = "https://data.alpaca.markets/v2";
const intervalMap: Record<Interval, string> = { "1m": "1Min", "5m": "5Min", "15m": "15Min", "1h": "1Hour", "1d": "1Day", "1w": "1Week" };
const krakenInterval: Record<Interval, number> = { "1m": 1, "5m": 5, "15m": 15, "1h": 60, "1d": 1440, "1w": 10080 };
const days: Record<Interval, number> = { "1m": 3, "5m": 10, "15m": 30, "1h": 120, "1d": 730, "1w": 3650 };
const json = async (url: string, init?: RequestInit) => {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`Market data provider returned ${response.status}`);
  return response.json() as Promise<any>;
};

export function isSupportedSymbol(symbol: string) { return symbol === "NDX" || /^(?:BTC|ETH)\/USD$/.test(symbol) || /^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol); }
export function normalizeInterval(value: unknown): Interval {
  if (typeof value === "string" && Object.hasOwn(intervalMap, value)) return value as Interval;
  throw new Error("interval must be one of 1m, 5m, 15m, 1h, 1d, 1w");
}
const startDate = (interval: Interval) => new Date(Date.now() - days[interval] * 86400000).toISOString();

async function stockBars(symbol: string, interval: Interval): Promise<Bar[]> {
  const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Stock market data is not configured");
  const query = new URLSearchParams({ timeframe: intervalMap[interval], start: startDate(interval), limit: "1000", sort: "desc", feed: "iex", adjustment: "split" });
  const data = await json(`${alpacaBase}/stocks/${encodeURIComponent(symbol)}/bars?${query}`, { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret } });
  return (data.bars ?? []).map((b: any) => ({ time: b.t, open: +b.o, high: +b.h, low: +b.l, close: +b.c, volume: +b.v })).reverse();
}

async function cryptoBars(symbol: string, interval: Interval): Promise<Bar[]> {
  const pair = symbol === "BTC/USD" ? "XBTUSD" : "ETHUSD";
  const data = await krakenJson("OHLC", pair, { interval: String(krakenInterval[interval]) });
  if (data.error?.length) throw new Error(`Kraken error: ${data.error.join(", ")}`);
  const candles = Object.values(data.result ?? {}).find(Array.isArray) as any[] | undefined;
  return (candles ?? []).map((b: any[]) => ({ time: new Date(Number(b[0]) * 1000).toISOString(), open: +b[1], high: +b[2], low: +b[3], close: +b[4], volume: +b[6] }));
}

async function krakenJson(endpoint: string, pair: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams({ pair, ...params });
  return json(`https://api.kraken.com/0/public/${endpoint}?${query}`, {
    cache: "no-store",
    headers: { accept: "application/json", "cache-control": "no-cache", pragma: "no-cache" }
  });
}

async function nasdaqBars(interval: Interval): Promise<Bar[]> {
  if (interval !== "1d" && interval !== "1w") throw new Error("NDX data is available at daily and weekly intervals");
  const key = process.env.FRED_API_KEY;
  if (!key) throw new Error("FRED market data is not configured");
  const query = new URLSearchParams({ series_id: "NASDAQ100", api_key: key, file_type: "json", observation_start: new Date(Date.now() - days[interval] * 86400000).toISOString().slice(0, 10) });
  if (interval === "1w") { query.set("frequency", "w"); query.set("aggregation_method", "eop"); }
  const data = await json(`https://api.stlouisfed.org/fred/series/observations?${query}`);
  return (data.observations ?? []).filter((o: any) => o.value !== ".").map((o: any) => { const close = +o.value; return { time: `${o.date}T00:00:00.000Z`, open: close, high: close, low: close, close, volume: 0 }; });
}

export async function getBars(symbol: string, interval: Interval): Promise<{ bars: Bar[]; source: string }> {
  if (!isSupportedSymbol(symbol)) throw new Error("Unsupported symbol");
  if (symbol === "NDX") return { bars: await nasdaqBars(interval), source: "FRED NASDAQ100 (daily close observations)" };
  if (symbol.endsWith("/USD")) return { bars: await cryptoBars(symbol, interval), source: "Kraken" };
  return { bars: await stockBars(symbol, interval), source: "Alpaca IEX" };
}

export async function getLatestBars(symbols: string[], interval: Interval): Promise<Record<string, { bar: Bar; source: string }>> {
  const result: Record<string, { bar: Bar; source: string }> = {};
  const stocks = symbols.filter(s => s !== "NDX" && !s.endsWith("/USD"));
  if (stocks.length && process.env.ALPACA_API_KEY && process.env.ALPACA_API_SECRET) {
    const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_API_SECRET;
    // Alpaca's multi-symbol limit is shared across symbols; fetch one symbol per
    // request so limit=1 always means the newest bar for that symbol.
    const stockResults = await Promise.allSettled(stocks.map(async symbol => {
      const query = new URLSearchParams({ symbols: symbol, timeframe: intervalMap[interval], limit: "1", sort: "desc", feed: "iex", adjustment: "split" });
      const data = await json(`${alpacaBase}/stocks/bars?${query}`, { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret } });
      const raw = data.bars?.[symbol]?.[0];
      if (!raw) throw new Error("No recent bar");
      return { symbol, bar: { time: raw.t, open: +raw.o, high: +raw.h, low: +raw.l, close: +raw.c, volume: +raw.v } as Bar };
    }));
    for (const item of stockResults) if (item.status === "fulfilled") result[item.value.symbol] = { bar: item.value.bar, source: "Alpaca IEX" };
  }
  const otherResults = await Promise.allSettled(symbols.filter(s => s === "NDX" || s.endsWith("/USD")).map(async symbol => {
    const response = await getBars(symbol, interval);
    const bar = response.bars.at(-1);
    return { symbol, bar, source: response.source };
  }));
  for (const item of otherResults) if (item.status === "fulfilled" && item.value.bar) result[item.value.symbol] = { bar: item.value.bar, source: item.value.source };
  return result;
}

export async function latestPrice(symbol: string): Promise<{ price: number; time: string; observedAt?: string; ageSeconds?: number; stale?: boolean; source?: string; bar?: Bar }> {
  if (symbol.endsWith("/USD")) {
    const pair = symbol === "BTC/USD" ? "XBTUSD" : "ETHUSD";
    const data = await krakenJson("Trades", pair, { count: "1" });
    if (data.error?.length) throw new Error(`Kraken error: ${data.error.join(", ")}`);
    const trades = Object.values(data.result ?? {}).find(Array.isArray) as any[] | undefined;
    const trade = trades?.at(-1);
    if (!trade || !Number.isFinite(+trade[0]) || !Number.isFinite(+trade[2])) throw new Error("Kraken returned no valid recent trade");
    const observedAt = new Date();
    const time = new Date(+trade[2] * 1000).toISOString();
    const ageSeconds = Math.max(0, Math.floor((observedAt.getTime() - +trade[2] * 1000) / 1000));
    return { price: +trade[0], time, observedAt: observedAt.toISOString(), ageSeconds, stale: ageSeconds > 60, source: "Kraken Spot Trades" };
  }
  if (symbol === "NDX") {
    const result = await nasdaqBars("1d"); const bar = result.at(-1);
    if (!bar) throw new Error("No recent NDX observation");
    return { price: bar.close, time: bar.time, bar };
  }
  const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Stock market data is not configured");
  const data = await json(`${alpacaBase}/stocks/${encodeURIComponent(symbol)}/trades/latest?feed=iex`, { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret } });
  return { price: +data.trade.p, time: data.trade.t };
}
