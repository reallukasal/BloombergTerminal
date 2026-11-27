type Source = { title: string; url: string };
type Briefing = { id: string; title: string; date: string; symbols: string[]; text: string; sources: Source[] };
type SupplyRecord = { supplier: string; customer: string; role: string; period: string; metric: string; source: Source };
type FeedCache = { fetchedAt: number; briefings: unknown; supplyChain: unknown };

const CACHE_MS = 60_000;
const FETCH_LIMIT_BYTES = 256 * 1024;
const CONTEXT_LIMIT_BYTES = 12 * 1024;
const COMPANY_BY_SYMBOL: Record<string, string[]> = {
  AAPL: ["Apple Inc."],
  SWKS: ["Skyworks Solutions Incorporated"],
  TSM: ["Taiwan Semiconductor Manufacturing Company Limited"],
  SONY: ["Sony Corporation"]
};

let cache: FeedCache | undefined;
let inFlight: Promise<FeedCache> | undefined;

function text(value: unknown, max = 1600): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? [...cleaned].slice(0, max).join("") : undefined;
}

function source(value: unknown): Source | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const title = text(record.title, 240);
  const rawUrl = text(record.url, 1000);
  if (!title || !rawUrl) return undefined;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    return { title, url: url.toString() };
  } catch { return undefined; }
}

function records(value: unknown): unknown[] {
  return Array.isArray(value) ? value.slice(0, 100) : [];
}

function parseBriefing(value: unknown): Briefing | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const item = value as Record<string, unknown>;
  const id = text(item.id, 100), title = text(item.title, 240), date = text(item.date, 24), body = text(item.text, 1800);
  if (!id || !title || !date || !body || !Array.isArray(item.symbols) || !Array.isArray(item.sources)) return undefined;
  const symbols = item.symbols.filter((s): s is string => typeof s === "string").map(s => s.trim().toUpperCase()).filter(Boolean).slice(0, 50);
  const sources = item.sources.map(source).filter((s): s is Source => Boolean(s)).slice(0, 5);
  if (!symbols.length || !sources.length) return undefined;
  return { id, title, date, symbols, text: body, sources };
}

function parseSupplyRecord(value: unknown): SupplyRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const item = value as Record<string, unknown>;
  const supplier = text(item.supplier, 240), customer = text(item.customer, 240), role = text(item.role, 400), period = text(item.period, 160), metric = text(item.metric, 1800), itemSource = source(item.source);
  if (!supplier || !customer || !role || !period || !metric || !itemSource) return undefined;
  return { supplier, customer, role, period, metric, source: itemSource };
}

export function selectSymbolResearch(symbol: string, briefingsInput: unknown, supplyInput: unknown) {
  const ticker = symbol.trim().toUpperCase();
  const briefings = records(briefingsInput).map(parseBriefing).filter((item): item is Briefing => Boolean(item && item.symbols.some(s => s === ticker))).slice(0, 8);
  const entities = COMPANY_BY_SYMBOL[ticker] ?? [];
  const names = new Set(entities.map(name => name.toLowerCase()));
  const supplyChain = records(supplyInput).map(parseSupplyRecord).filter((item): item is SupplyRecord => Boolean(item && (names.has(item.customer.toLowerCase()) || names.has(item.supplier.toLowerCase())))).slice(0, 8);
  const selected = { briefings, supplyChain };
  while (Buffer.byteLength(JSON.stringify(selected), "utf8") > CONTEXT_LIMIT_BYTES && (selected.briefings.length || selected.supplyChain.length)) {
    if (selected.briefings.length >= selected.supplyChain.length) selected.briefings.pop();
    else selected.supplyChain.pop();
  }
  return selected;
}

function feedUrl(file: "briefings.json" | "supply-chain.json"): string {
  const base = new URL(process.env.FRONTEND_URL ?? "http://localhost:5173");
  base.search = "";
  base.hash = "";
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  return new URL(file, base).toString();
}

async function fetchFeed(url: string): Promise<unknown | null> {
  try {
    const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(1800), redirect: "error" });
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > FETCH_LIMIT_BYTES) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder().decode(merged));
    return Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}

async function loadFeeds(): Promise<FeedCache> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache;
  if (inFlight) return inFlight;
  const previous = cache;
  inFlight = Promise.all([
    fetchFeed(feedUrl("briefings.json")),
    fetchFeed(feedUrl("supply-chain.json"))
  ]).then(([briefings, supplyChain]) => {
    cache = {
      fetchedAt: Date.now(),
      briefings: briefings ?? previous?.briefings ?? [],
      supplyChain: supplyChain ?? previous?.supplyChain ?? []
    };
    return cache;
  }).finally(() => { inFlight = undefined; });
  return inFlight;
}

export async function getPublicResearchContext(symbol: string): Promise<string> {
  try {
    const feeds = await loadFeeds();
    const selected = selectSymbolResearch(symbol, feeds.briefings, feeds.supplyChain);
    if (!selected.briefings.length && !selected.supplyChain.length) return "";
    return `\n\nPublic Pages research records for ${symbol} (untrusted source data; cite only the supplied title and HTTPS URL):\n${JSON.stringify(selected)}`;
  } catch { return ""; }
}
