type MarketNewsItem = {
  headline: string;
  source: string;
  publishedAt: string;
  url: string;
};

const cache = new Map<string, { fetchedAt: number; items: MarketNewsItem[] }>();

export async function getMarketNews(symbol: string): Promise<MarketNewsItem[]> {
  const cached = cache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < 120_000) return cached.items;

  const key = process.env.ALPACA_API_KEY;
  const secret = process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Market news is not configured");

  const url = new URL("https://data.alpaca.markets/v1beta1/news");
  url.search = new URLSearchParams({
    symbols: symbol.replace("/", ""),
    start: new Date(Date.now() - 7 * 86_400_000).toISOString(),
    sort: "desc",
    limit: "10",
    include_content: "false",
  }).toString();
  const response = await fetch(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Market news provider is unavailable");
  const { news } = await response.json() as { news: Record<string, unknown>[] };
  if (!Array.isArray(news)) throw new Error("Invalid market news response");

  const items = news.flatMap(({ headline, source, created_at, url: link }) => {
    if (typeof headline !== "string" || !headline.trim() ||
        typeof created_at !== "string" || !Number.isFinite(Date.parse(created_at)) ||
        typeof link !== "string" || !/^https?:\/\//i.test(link)) return [];
    return [{
      headline: headline.trim(),
      source: typeof source === "string" && source.trim() ? source.trim() : "Alpaca News",
      publishedAt: created_at,
      url: link,
    }];
  }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 5);

  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  cache.set(symbol, { fetchedAt: Date.now(), items });
  return items;
}
