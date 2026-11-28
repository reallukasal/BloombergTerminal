import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import { requireSession, issueSession, cookieValue, oauthStateCookie, isAllowlisted } from "./auth.js";
import { getWatchlist, normalizeSymbols, putWatchlist, saveGithubCredential } from "./watchlist.js";
import { getBars, getLatestBars, isSupportedSymbol, latestPrice, normalizeInterval } from "./market.js";
import { getMarketNews } from "./marketNews.js";
import { streamResearchAnswer } from "./copilot.js";

const app = express();
const frontendUrl = (process.env.FRONTEND_URL ?? "http://localhost:5173").replace(/\/+$/, "");
app.disable("x-powered-by");
app.set("trust proxy", 1);
const frontendOrigin = new URL(frontendUrl).origin;
const apiBaseUrl = () => {
  const configured = process.env.API_PUBLIC_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const appName = process.env.CONTAINER_APP_NAME;
  const dnsSuffix = process.env.CONTAINER_APP_ENV_DNS_SUFFIX;
  return appName && dnsSuffix ? `https://${appName}.${dnsSuffix}` : "";
};
const callbackUrl = () => `${apiBaseUrl()}/api/auth/callback`;
app.use(cors({ origin: frontendOrigin, methods: ["GET", "PUT", "POST"], allowedHeaders: ["Authorization", "Content-Type"], maxAge: 600 }));
app.use(express.json({ limit: "16kb" }));

app.get("/healthz", (_req, res) => res.json({ ok: true }));
app.get("/api/login", (_req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId || !apiBaseUrl()) return res.status(503).send("GitHub OAuth is not configured");
  const state = crypto.randomBytes(24).toString("base64url");
  oauthStateCookie(res, state);
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callbackUrl());
  url.searchParams.set("scope", "read:user");
  url.searchParams.set("state", state);
  res.redirect(url.toString());
});

app.get("/api/auth/callback", async (req, res) => {
  try {
    const state = String(req.query.state ?? "");
    if (!state || state !== cookieValue(req, "oauth_state")) return res.status(400).send("Invalid OAuth state");
    res.clearCookie("oauth_state", { path: "/api/auth" });
    if (req.query.error) return res.redirect(`${frontendUrl}/#error=github_oauth_denied`);
    const clientId = process.env.GITHUB_CLIENT_ID, clientSecret = process.env.GITHUB_CLIENT_SECRET;
    if (!clientId || !clientSecret || typeof req.query.code !== "string") return res.status(503).send("GitHub OAuth is not configured");
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code: req.query.code, redirect_uri: callbackUrl() }) });
    const tokenData = await tokenResponse.json() as any;
    if (!tokenResponse.ok || !tokenData.access_token) throw new Error("GitHub token exchange failed");
    const profileResponse = await fetch("https://api.github.com/user", { headers: { authorization: `Bearer ${tokenData.access_token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "BloombergTerminal" } });
    if (!profileResponse.ok) throw new Error("GitHub profile lookup failed");
    const profile = await profileResponse.json() as any;
    if (!isAllowlisted(String(profile.login))) return res.redirect(`${frontendUrl}/#error=not_allowlisted`);
    await saveGithubCredential(String(profile.id), tokenData.access_token);
    const session = issueSession({ id: String(profile.id), login: profile.login, name: profile.name ?? undefined, avatarUrl: profile.avatar_url ?? undefined });
    res.redirect(`${frontendUrl}/#token=${encodeURIComponent(session)}`);
  } catch (error) {
    console.error("OAuth callback failed", error);
    res.redirect(`${frontendUrl}/#error=login_failed`);
  }
});

app.get("/api/session", requireSession, (req, res) => res.json({ user: { id: req.user!.id, login: req.user!.login, name: req.user!.name, avatarUrl: req.user!.avatarUrl } }));
app.get("/api/watchlist", requireSession, async (req, res, next) => {
  try { res.json({ symbols: await getWatchlist(req.user!.id) }); } catch (error) { next(error); }
});
app.put("/api/watchlist", requireSession, async (req, res, next) => {
  try { const symbols = normalizeSymbols(req.body?.symbols); await putWatchlist(req.user!.id, symbols); res.json({ symbols }); } catch (error) { next(error); }
});
app.get("/api/bars", requireSession, async (req, res, next) => {
  try {
    const symbol = String(req.query.symbol ?? "").trim().toUpperCase();
    if (!isSupportedSymbol(symbol)) return res.status(400).json({ error: "Unsupported symbol" });
    const interval = normalizeInterval(req.query.interval);
    res.json(await getBars(symbol, interval));
  } catch (error) { next(error); }
});

app.get("/api/news", requireSession, async (req, res) => {
  const symbol = String(req.query.symbol ?? "").trim().toUpperCase();
  if (!isSupportedSymbol(symbol)) return res.status(400).json({ error: "Unsupported symbol" });
  if (!process.env.ALPACA_API_KEY || !process.env.ALPACA_API_SECRET) {
    return res.status(503).json({ code: "news_not_configured" });
  }
  try {
    res.json({ items: await getMarketNews(symbol) });
  } catch {
    res.status(503).json({ error: "Market news unavailable" });
  }
});

app.get("/api/stream", requireSession, async (req, res) => {
  let symbols: string[];
  try { symbols = normalizeSymbols(String(req.query.symbols ?? "").split(",").filter(Boolean)); } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  if (!symbols.length || symbols.length > 20 || !symbols.every(isSupportedSymbol)) return res.status(400).json({ error: "Provide 1 to 20 supported symbols" });
  let interval;
  try { interval = normalizeInterval(req.query.interval ?? "1m"); } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  res.status(200).set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  res.write(": connected\n\n");
  const cryptoSymbols = symbols.filter(symbol => symbol.endsWith("/USD"));
  const otherSymbols = symbols.filter(symbol => !symbol.endsWith("/USD"));
  let quoteBusy = false, otherBusy = false;
  const send = (payload: Record<string, unknown>) => { if (!res.destroyed) res.write(`data: ${JSON.stringify(payload)}\n\n`); };
  const pollCrypto = async () => {
    if (quoteBusy || res.destroyed) return;
    quoteBusy = true;
    try {
      await Promise.all(cryptoSymbols.map(async symbol => {
        const quotePromise = latestPrice(symbol).then(quote => send({ symbol, type: "quote", price: quote.price, time: quote.time, priceTime: quote.time, observedAt: quote.observedAt, ageSeconds: quote.ageSeconds, stale: quote.stale, source: quote.source, priceSource: quote.source })).catch(() => send({ symbol, type: "quote", error: "quote_unavailable", observedAt: new Date().toISOString() }));
        const barPromise = getBars(symbol, interval).then(result => {
          const bar = result.bars.at(-1);
          if (!bar) throw new Error("No recent bar");
          const observedAt = new Date();
          const barAgeSeconds = Math.max(0, Math.floor((observedAt.getTime() - Date.parse(bar.time)) / 1000));
          const intervalSeconds: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "1d": 86400, "1w": 604800 };
          return send({ symbol, type: "bar", bar, barTime: bar.time, barAgeSeconds, barStale: barAgeSeconds > (intervalSeconds[interval] ?? 60) * 2 + 60, interval, barSource: result.source, source: result.source, observedAt: observedAt.toISOString() });
        }).catch(() => send({ symbol, type: "bar", error: "bar_unavailable", interval, observedAt: new Date().toISOString() }));
        await Promise.all([quotePromise, barPromise]);
      }));
    } finally { quoteBusy = false; }
  };
  const pollOther = async () => {
    if (otherBusy || res.destroyed || !otherSymbols.length) return;
    otherBusy = true;
    try {
      const latest = await getLatestBars(otherSymbols, interval);
      for (const symbol of otherSymbols) {
        const entry = latest[symbol];
        if (entry) send({ symbol, type: "bar", price: entry.bar.close, time: entry.bar.time, barTime: entry.bar.time, bar: entry.bar, interval, source: entry.source });
        else send({ symbol, type: "quote", error: "quote_unavailable", observedAt: new Date().toISOString() });
      }
    } catch {
      for (const symbol of otherSymbols) send({ symbol, type: "quote", error: "quote_unavailable", observedAt: new Date().toISOString() });
    } finally { otherBusy = false; }
  };
  void pollCrypto(); void pollOther();
  const cryptoTimer = cryptoSymbols.length ? setInterval(() => void pollCrypto(), 4000) : undefined;
  const otherTimer = otherSymbols.length ? setInterval(() => void pollOther(), 10000) : undefined;
  req.on("close", () => { if (cryptoTimer) clearInterval(cryptoTimer); if (otherTimer) clearInterval(otherTimer); });
});

app.post("/api/chat", requireSession, async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  const symbol = typeof req.body?.symbol === "string" ? req.body.symbol.toUpperCase() : "";
  let interval;
  try { interval = normalizeInterval(req.body?.interval); } catch (error) { return res.status(400).json({ error: (error as Error).message }); }
  if (!message || message.length > 4000) return res.status(400).json({ error: "message must contain 1 to 4000 characters" });
  if (!isSupportedSymbol(symbol)) return res.status(400).json({ error: "Unsupported symbol" });
  res.status(200).set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  try { await streamResearchAnswer(res, req.user!, message, symbol, interval); }
  catch (error) { console.error("Copilot request failed", error); if (!res.destroyed) res.write(`data: ${JSON.stringify({ error: "research_request_failed" })}\n\n`); }
  if (!res.destroyed) res.end();
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("API request failed", error);
  if (res.headersSent) return res.end();
  const message = error instanceof Error ? error.message : "Request failed";
  res.status(message.includes("must ") || message.startsWith("One or more") || message.startsWith("interval must") ? 400 : 502).json({ error: message });
});

const port = Number(process.env.PORT ?? 8080);
app.listen(port, "0.0.0.0", () => console.log(`API listening on ${port}`));
