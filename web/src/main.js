import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
} from "lightweight-charts";
import "./style.css";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const initialSymbols = [
  "AAPL",
  "NVDA",
  "MSFT",
  "AMZN",
  "GOOGL",
  "META",
  "TSLA",
  "QQQ",
  "BTC/USD",
  "ETH/USD",
  "NDX",
];
const names = {
  AAPL: "Apple Inc.",
  NVDA: "NVIDIA Corp.",
  MSFT: "Microsoft",
  AMZN: "Amazon.com",
  GOOGL: "Alphabet A",
  META: "Meta Platforms",
  TSLA: "Tesla Inc.",
  QQQ: "Invesco QQQ",
  "BTC/USD": "Bitcoin / US-Dollar",
  "ETH/USD": "Ethereum / US-Dollar",
  NDX: "NASDAQ 100",
  SWKS: "Skyworks Solutions",
  TSM: "Taiwan Semiconductor",
  SONY: "Sony Group",
  HNHPF: "Hon Hai Precision Industry (Foxconn)",
};
const entitySymbols = {
  "APPLE INC.": "AAPL",
  APPLE: "AAPL",
  "SKYWORKS SOLUTIONS": "SWKS",
  "SKYWORKS SOLUTIONS INCORPORATED": "SWKS",
  "TAIWAN SEMICONDUCTOR MANUFACTURING COMPANY LIMITED": "TSM",
  "TAIWAN SEMICONDUCTOR MANUFACTURING CO.": "TSM",
  "SONY CORPORATION": "SONY",
  "HON HAI PRECISION INDUSTRY COMPANY LIMITED (FOXCONN)": "HNHPF",
  FOXCONN: "HNHPF",
  NVIDIA: "NVDA",
  "NVIDIA CORPORATION": "NVDA",
};
const seed = {
  AAPL: 228.87,
  NVDA: 142.01,
  MSFT: 415.32,
  AMZN: 225.94,
  GOOGL: 174.22,
  META: 612.77,
  TSLA: 352.56,
  QQQ: 518.49,
  "BTC/USD": 96384,
  "ETH/USD": 3618.4,
  NDX: 21804.3,
  SWKS: 94,
  TSM: 185,
  SONY: 24,
  HNHPF: 16,
};
const indicators = [
  { id: "SMA 20", group: "Im Chart", label: "Gleitender Durchschnitt · 20 Perioden", color: "#986218" },
  { id: "SMA 50", group: "Im Chart", label: "Gleitender Durchschnitt · 50 Perioden", color: "#3769ae" },
  { id: "SMA 200", group: "Im Chart", label: "Gleitender Durchschnitt · 200 Perioden", color: "#7b4ea5" },
  { id: "VWAP", group: "Im Chart", label: "Volumengewichteter Preis ab dem ersten geladenen Balken", color: "#ac4b32" },
  { id: "QQQ REL", group: "Im Chart", label: "Kurs und QQQ im Vergleich · Startwert 100", color: "#197c72" },
  { id: "RSI 14", group: "Kennzahlen", label: "Momentum · 14 Perioden" },
  { id: "ATR 14", group: "Kennzahlen", label: "Durchschnittliche Handelsspanne · 14 Perioden" },
];
const indicatorGroups = ["Im Chart", "Kennzahlen"];

function loadIndicatorSelection() {
  try {
    const saved = JSON.parse(localStorage.getItem("terminal-indicators"));
    if (Array.isArray(saved)) return new Set(indicators.filter(({ id }) => saved.includes(id)).map(({ id }) => id));
  } catch {}
  return new Set(["SMA 20", "RSI 14"]);
}

const state = {
  symbols: [...initialSymbols],
  selected: "NVDA",
  interval: "1d",
  view: "chart",
  prices: {},
  changes: {},
  quoteEvents: {},
  bars: [],
  lastBarSource: "",
  stream: null,
  streamConnected: false,
  session: null,
  commandOpen: false,
  chatMessages: [],
  briefs: [],
  indicators: loadIndicatorSelection(),
  news: null,
  supply: [],
  watchEditing: false,
};
const $ = (s, root = document) => root.querySelector(s);
const fmt = (v, s = "") =>
  Number.isFinite(Number(v))
    ? `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";
const esc = (s = "") =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

const iconPaths = {
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  login: '<path d="M13 6h5v5m0-5-7 7M18 13v5H6V6h5"/>',
  expand: '<path d="M9 5H5v4m10-4h4v4m0 6v4h-4m-6 0H5v-4"/>',
  collapse: '<path d="M5 9h4V5m10 4h-4V5m4 10h-4v4M5 15h4v4"/>',
  indicators: '<path d="M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4"/>',
  candles: '<path d="M7 4v3m0 7v5m10-15v5m0 6v4"/><rect x="5" y="7" width="4" height="7" rx="1"/><rect x="15" y="9" width="4" height="6" rx="1"/>',
  send: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
};
const icon = (name) => `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name]}</svg>`;

document.querySelector("#app").innerHTML = `
  <header class="topbar">
    <a class="brand" href="#" data-view="chart"><img src="${import.meta.env.BASE_URL}terminal.svg" class="brand-mark" width="36" height="36" alt=""><span>Terminal</span></a>
    <div class="market-state"><i class="live-dot" id="market-dot"></i><span>MARKTDATEN</span><b id="market-mode">DEMO</b><span class="top-divider"></span><span class="clock" id="clock">--:--:-- ET</span></div>
    <div class="top-actions"><button class="icon-btn" aria-label="Suche öffnen" title="Suche (/)" data-action="search">${icon("search")}</button><button class="profile" id="profile" aria-label="Anmelden" title="Datenanbieter verbinden" data-action="login">${icon("login")}</button></div>
  </header>
  <nav class="main-nav" aria-label="Hauptnavigation"><div class="nav-links"><button class="nav-item active" data-view="chart" aria-current="page">Märkte</button><button class="nav-item" data-view="splc">Lieferketten</button><button class="nav-item" data-view="research">Research</button><button class="nav-item" data-view="copilot">Copilot</button></div><div class="nav-right"><span>US-MÄRKTE</span><span class="session-pill"><i></i> NYSE · NASDAQ</span></div></nav>
  <main class="workspace">
    <aside class="watch-panel panel"><div class="panel-heading"><div><span class="eyebrow">MARKTÜBERSICHT</span><h2>Watchlist <span id="watch-count">11</span></h2></div><button class="subtle-icon" title="Symbol hinzufügen" aria-label="Symbol hinzufügen" data-action="add">${icon("add")}</button></div><label class="watch-search">${icon("search")}<input id="watch-filter" placeholder="Symbol suchen…" aria-label="Watchlist filtern"><kbd>⌘ K</kbd></label><div class="watch-columns"><span>Symbol</span><span>Kurs</span><span>Änd. %</span></div><div id="watch-list" class="watch-list"></div><div class="watch-footer"><span><i class="live-dot"></i> KURSE · API / DEMO</span><button data-action="edit-watch">Bearbeiten</button></div></aside>
    <section class="center-column"><section class="instrument panel"><div class="instrument-top"><div><div class="instrument-name"><span class="instrument-icon" id="ticker-icon">N</span><span id="ticker-title">NVIDIA Corporation</span><span class="venue" id="venue">NASDAQ</span></div><div class="ticker-label" id="ticker-sub">NVDA · NVIDIA CORP.</div></div><button class="star-btn" title="Zur Watchlist hinzufügen" aria-label="Zur Watchlist hinzufügen" data-action="star">${icon("star")}</button></div><div class="quote-row"><div class="quote-price" id="quote-price">—</div><div class="quote-change" id="quote-change">—</div><time class="quote-meta" id="quote-meta">KURSZEIT —</time><div class="quote-extra"><span>VOLUMEN <b id="quote-volume">—</b></span><span>MARKTKAP. <b id="quote-cap">—</b></span></div></div></section>
    <section class="chart-panel panel"><div class="chart-toolbar"><div class="range-tabs" role="group" aria-label="Chart-Zeitraum">${["1m", "5m", "15m", "1h", "1d", "1w"].map((x, i) => `<button data-interval="${x}" class="${x === "1d" ? "selected" : ""}">${x.toUpperCase()}</button>`).join("")}</div><div class="chart-tools"><button class="tool-btn selected" data-charttype="candle" title="Kerzenchart" aria-label="Kerzenchart">${icon("candles")} <span>Kerzen</span></button><span class="tool-sep"></span><button class="tool-btn" data-action="indicator" aria-label="Indikatoren verwalten" aria-haspopup="dialog">${icon("indicators")} <span>Indikatoren <b id="indicator-count"></b></span></button><button class="tool-btn" data-action="fullscreen" title="Chart vergrößern" aria-label="Chart vergrößern" aria-pressed="false">${icon("expand")}</button></div></div><div class="chart-legend"><span><i class="legend-square up"></i> OPEN <b id="ohlc-o">—</b></span><span><i class="legend-square down"></i> HIGH <b id="ohlc-h">—</b></span><span>LOW <b id="ohlc-l">—</b></span><span>CLOSE <b id="ohlc-c">—</b></span><span class="legend-volume">VOLUME <b id="ohlc-v">—</b></span></div><div class="chart-wrap"><div id="price-chart"></div><div id="chart-empty" class="chart-empty" hidden><span>◌</span><b>Keine Kursdaten verfügbar</b><small>Die Verbindung wird erneut versucht.</small></div></div><div class="chart-foot"><span>Quelle: <b id="chart-source">MARKT-DATEN</b></span><span>Währung: USD</span></div></section>
    <section class="lower-grid"><article class="panel mini-panel"><div class="mini-heading"><div><span class="eyebrow">TECHNISCHE ANALYSE</span><h3>Indikatoren</h3></div><button class="text-btn" data-action="indicator" aria-haspopup="dialog">Verwalten</button></div><div class="indicator-list" id="indicator-list"></div><div class="indicator-note" id="indicator-values"></div></article><article class="panel mini-panel market-snapshot"><div class="mini-heading"><div><span class="eyebrow">MARKTDATEN</span><h3>Letzter Kursbalken</h3></div><span class="as-of" id="as-of-label">—</span></div><div class="stats-grid"><div><span>HOCH</span><b id="stat-high">—</b></div><div><span>TIEF</span><b id="stat-low">—</b></div><div><span>ERÖFFNUNG</span><b id="stat-open">—</b></div><div><span>VORHERIGER SCHLUSS</span><b id="stat-prev">—</b></div></div></article></section></section>
    <aside class="right-column" id="right-column"><section class="panel movers"><div class="side-heading"><div><span class="eyebrow">MARKT PULS</span><h3>Watchlist-Momentum</h3></div><button class="text-btn" data-view="research">RESEARCH →</button></div><div class="mover-list" id="movers"></div><div class="side-foot">WATCHLIST · KEIN MARKT-SCANNER</div></section><section class="panel news-panel"><div class="side-heading"><div><span class="eyebrow" id="news-symbol"></span><h3>Marktnachrichten</h3></div><button class="text-btn" data-action="refresh-news" hidden>Neu laden</button></div><div class="news-list" id="news-list" aria-live="polite"></div></section><section class="panel copilot-card"><div class="copilot-head"><span class="ai-spark">✳</span><div><b>Terminal Copilot</b><span>KI-gestützte Marktanalyse</span></div><span class="beta">BETA</span></div><div class="prompt-pills"><button data-prompt="Fasse die heutige Marktbewegung zusammen.">Tagesausblick</button><button id="copilot-symbol-prompt" data-prompt="Was bewegt ${state.selected} heute?">${state.selected} analysieren</button></div><button class="ask-btn" data-view="copilot">Frage stellen <span>→</span></button></section></aside>
    <section class="splc-workspace" id="splc-workspace" hidden></section>
  </main>
  <footer class="statusbar"><div><span class="status-led" id="connection-dot" aria-hidden="true"></span><span id="connection-label">DEMO-DATEN · LOKAL</span><span class="status-divider"></span>KEIN HANDELSMODUL</div><div><span>NYSE</span><b>09:30–16:00 ET</b><span class="status-divider"></span><span>NASDAQ</span><b>09:30–16:00 ET</b></div><div><span>MARKT-DATEN FÜR INFORMATIONEN</span><span class="status-divider"></span>© Terminal</div></footer>
  <div class="toast" id="toast" role="status"></div><dialog id="command-dialog" closedby="any" aria-labelledby="command-title" class="command-dialog"><form id="command-form"><div class="command-title"><img src="${import.meta.env.BASE_URL}terminal.svg" class="brand-mark" width="20" height="20" alt=""><b id="command-title">Terminal-Befehl</b><kbd>ESC</kbd></div><div class="command-input-wrap"><span>›</span><input id="command-input" autofocus autocomplete="off" placeholder="Symbol oder Befehl eingeben…" aria-label="Terminal-Befehl"></div><div class="command-hints"><span>BEISPIELE</span><button type="button" data-command="NVDA">NVDA</button><button type="button" data-command="QQQ">QQQ</button><button type="button" data-command="BTC/USD">BTC/USD</button><button type="button" data-command="RESEARCH">RESEARCH</button></div><button class="dialog-close" type="button" data-action="close-command" aria-label="Schließen">${icon("close")}</button></form></dialog>
  <dialog id="add-dialog" closedby="any" aria-labelledby="add-title" class="small-dialog"><form id="add-form" method="dialog"><h3 id="add-title">Symbol zur Watchlist</h3><p>Gib ein Börsensymbol ein, zum Beispiel AAPL oder BTC/USD.</p><input id="add-input" autofocus placeholder="SYMBOL" aria-label="Börsensymbol"><div class="dialog-actions"><button class="secondary-btn" type="button" data-action="close-add">Abbrechen</button><button class="primary-btn" id="confirm-add" type="submit">Hinzufügen</button></div><button class="dialog-close" type="button" data-action="close-add" aria-label="Schließen">${icon("close")}</button></form></dialog>
  <dialog id="indicator-dialog" class="indicator-dialog" closedby="any" aria-labelledby="indicator-title">
    <header><h2 id="indicator-title">Indikatoren</h2><button class="dialog-close" data-action="close-indicators" aria-label="Schließen">${icon("close")}</button></header>
    <p>Die Auswahl wirkt sofort und wird auf diesem Gerät gespeichert.</p>
    ${indicatorGroups.map((group) => `<fieldset><legend>${group}</legend>${indicators.filter((item) => item.group === group).map(({ id, label }) => `<label><input type="checkbox" data-indicator-option="${id}" ${id === indicators[0].id ? "autofocus" : ""}><span><b>${id === "QQQ REL" ? "Vergleich mit QQQ" : id}</b><small>${label}</small></span></label>`).join("")}</fieldset>`).join("")}
    <footer><button class="primary-btn" data-action="close-indicators">Fertig</button></footer>
  </dialog>
  <dialog id="chat-dialog" closedby="any" aria-labelledby="chat-title" class="chat-dialog"><div class="chat-shell"><div class="chat-top"><div><span class="ai-spark">✳</span><b id="chat-title">Terminal Copilot</b><span class="beta">BETA</span></div><button class="dialog-close" data-action="close-chat" aria-label="Schließen">${icon("close")}</button></div><div class="chat-context">KONTEXT <b id="chat-context">NVDA · 1D</b></div><div class="chat-body" id="chat-body"><div class="chat-welcome"><span class="ai-spark">✳</span><b>Was möchtest du über die Märkte wissen?</b><p>Ich kann Kurse einordnen, Unternehmensmeldungen zusammenfassen und Kennzahlen erklären.</p><button data-prompt="Fasse die heutige Marktbewegung zusammen.">Fasse die heutige Marktbewegung zusammen</button><button id="chat-risk-prompt" data-prompt="Was sind die wichtigsten Risiken für ${state.selected}?">Welche Risiken gibt es für ${state.selected}?</button></div></div><form class="chat-form" id="chat-form"><input id="chat-input" autofocus placeholder="Frage zu Märkten oder Symbolen…" aria-label="Nachricht an Terminal Copilot"><button type="submit" aria-label="Senden">${icon("send")}</button></form><div class="chat-disclaimer">KI-Antworten können Fehler enthalten. Keine Anlageberatung.</div></div></dialog>
`;

let chart,
  candles,
  volumeSeries,
  indicatorSeries = {},
  resizeObserver;
function initChart() {
  const el = $("#price-chart");
  const theme = getComputedStyle(el);
  const chartColor = (name) => theme.getPropertyValue(`--chart-${name}`).trim();
  chart = createChart(el, {
    width: el.clientWidth || 700,
    height: el.clientHeight || 400,
    layout: {
      background: { type: ColorType.Solid, color: chartColor("bg") },
      textColor: chartColor("axis"),
      fontFamily: getComputedStyle(document.documentElement).fontFamily,
      fontSize: 11,
    },
    grid: { vertLines: { color: chartColor("grid") }, horzLines: { color: chartColor("grid") } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: chartColor("cursor"), labelBackgroundColor: chartColor("label") },
      horzLine: { color: chartColor("cursor"), labelBackgroundColor: chartColor("label") },
    },
    rightPriceScale: {
      borderColor: chartColor("edge"),
      scaleMargins: { top: 0.1, bottom: 0.23 },
    },
    leftPriceScale: { visible: true, borderColor: chartColor("edge") },
    timeScale: {
      borderColor: chartColor("edge"),
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 3,
    },
    localization: {
      locale: "de-DE",
      priceFormatter: (v) =>
        "$" +
        v.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
    },
  });
  candles = chart.addSeries(CandlestickSeries, {
    upColor: "#0b8660",
    downColor: "#c83755",
    borderUpColor: "#0b8660",
    borderDownColor: "#c83755",
    wickUpColor: "#0b8660",
    wickDownColor: "#c83755",
    priceLineColor: "#496da3",
    lastValueVisible: true,
  });
  volumeSeries = chart.addSeries(HistogramSeries, {
    priceScaleId: "",
    priceFormat: { type: "volume" },
    lastValueVisible: false,
    priceLineVisible: false,
    scaleMargins: { top: 0.83, bottom: 0 },
  });
  indicatorSeries = {
    "SMA 20": chart.addSeries(LineSeries, {
      color: "#986218",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    }),
    "SMA 50": chart.addSeries(LineSeries, {
      color: "#3769ae",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    }),
    "SMA 200": chart.addSeries(LineSeries, {
      color: "#7b4ea5",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    }),
    VWAP: chart.addSeries(LineSeries, {
      color: "#ac4b32",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    }),
    "QQQ REL": chart.addSeries(LineSeries, {
      color: "#197c72",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      priceScaleId: "left",
    }),
    "ASSET REL": chart.addSeries(LineSeries, {
      color: "#736426",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      priceScaleId: "left",
    }),
  };
  chart.subscribeCrosshairMove((param) => {
    const b = param.seriesData.get(candles);
    if (!b) return;
    $("#ohlc-o").textContent = "$" + b.open.toFixed(2);
    $("#ohlc-h").textContent = "$" + b.high.toFixed(2);
    $("#ohlc-l").textContent = "$" + b.low.toFixed(2);
    $("#ohlc-c").textContent = "$" + b.close.toFixed(2);
    $("#ohlc-v").textContent =
      param.seriesData.get(volumeSeries)?.value?.toLocaleString("de-DE") || "—";
  });
  resizeObserver = new ResizeObserver((entries) => {
    const { width, height } = entries[0].contentRect;
    if (width && height) chart.applyOptions({ width, height });
  });
  resizeObserver.observe(el);
}
function mockBars(symbol, interval) {
  const now = Math.floor(Date.now() / 1000),
    base = state.prices[symbol] || seed[symbol] || 100;
  const step =
    { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "1d": 86400, "1w": 604800 }[
      interval
    ] || 86400;
  let p = base * 0.91;
  return Array.from({ length: 120 }, (_, i) => {
    const time = Math.floor((now - (119 - i) * step) / step) * step;
    const wave =
      Math.sin(i * 0.31) * 0.004 + Math.cos(i * 0.13) * 0.003 + 0.0003;
    const open = p,
      close = p * (1 + wave);
    const high = Math.max(open, close) * (1 + Math.random() * 0.004),
      low = Math.min(open, close) * (1 - Math.random() * 0.004);
    p = close;
    return {
      time,
      open: +open.toFixed(2),
      high: +high.toFixed(2),
      low: +low.toFixed(2),
      close: +close.toFixed(2),
      volume: Math.round(800000 + Math.random() * 3500000),
    };
  });
}
function normalizeBars(bars = []) {
  return bars
    .map((b) => ({
      ...b,
      time:
        typeof b.time === "string"
          ? Math.floor(Date.parse(b.time) / 1000)
          : b.time,
    }))
    .filter((b) => Number.isFinite(b.time));
}
async function loadBars() {
  const symbol = state.selected,
    interval = state.interval,
    requestedAt = Date.now();
  $("#chart-empty").hidden = true;
  try {
    const res = await fetch(
      `${API}/api/bars?symbol=${encodeURIComponent(symbol)}&interval=${interval}`,
      { headers: authHeaders() },
    );
    if (!res.ok) throw new Error();
    const data = await res.json();
    if (symbol !== state.selected || interval !== state.interval) return;
    state.bars = normalizeBars(data.bars || []);
    state.lastBarSource = data.source || "API";
    $("#chart-source").textContent = state.lastBarSource;
    state.dataMode = "api";
    setMarketMode("API");
    $("#connection-label").textContent = state.session?.user?.login
      ? `ANGEMELDET · ${state.session.user.login}`
      : "API-DATEN";
  } catch {
    if (!demoAllowed()) {
      state.bars = [];
      state.dataMode = "disconnected";
      state.lastBarSource = "";
      $("#chart-source").textContent = "KEINE VERBINDUNG";
      $("#chart-empty").hidden = false;
      $("#chart-empty b").textContent = "Keine Kursdaten verfügbar";
      $("#chart-empty small").textContent = "Anmeldung oder Verbindung prüfen.";
      setMarketMode("GETRENNT");
    } else {
      state.bars = mockBars(symbol, interval);
      state.lastBarSource = "DEMO-DATEN";
      $("#chart-source").textContent = "DEMO-DATEN";
      state.dataMode = "demo";
      setMarketMode("DEMO");
    }
  }
  candles.setData(state.bars);
  volumeSeries.setData(
    state.bars.map((b) => ({
      time: b.time,
      value: b.volume || 0,
      color:
        b.close >= b.open ? "rgba(11,134,96,.2)" : "rgba(200,55,85,.2)",
    })),
  );
  applyIndicators();
  chart.timeScale().fitContent();
  const last = state.bars.at(-1),
    prev = state.bars.at(-2);
  if (last) {
    if (!state.quoteEvents[symbol] || state.quoteEvents[symbol].receivedAt < requestedAt) {
      updateQuote(
        last.close,
        prev?.close ? (last.close / prev.close - 1) * 100 : undefined,
      );
    }
    $("#stat-high").textContent = "$" + last.high.toFixed(2);
    $("#stat-low").textContent = "$" + last.low.toFixed(2);
    $("#stat-open").textContent = "$" + last.open.toFixed(2);
    $("#stat-prev").textContent = prev ? "$" + prev.close.toFixed(2) : "—";
    $("#as-of-label").textContent = interval.toUpperCase();
    drawWatchlist($("#watch-filter").value);
    drawMovers();
  } else {
    $("#quote-price").textContent = "—";
    $("#quote-change").innerHTML = "—";
    $("#stat-high").textContent =
      $("#stat-low").textContent =
      $("#stat-open").textContent =
      $("#stat-prev").textContent =
        "—";
    $("#chart-empty").hidden = false;
  }
  renderQuoteStatus();
}
function activeIndicator(name) {
  return state.indicators.has(name);
}
function renderIndicators() {
  $("#indicator-count").textContent = state.indicators.size;
  $("#indicator-list").innerHTML = indicators
    .filter(({ id }) => activeIndicator(id))
    .map(({ id, color }) => `<button class="indicator-chip active" data-indicator="${id}" aria-label="${id} entfernen">${color ? `<i style="background:${color}" aria-hidden="true"></i>` : ""}${id}<b aria-hidden="true">×</b></button>`)
    .join("") || '<span class="indicator-note">Keine Indikatoren ausgewählt.</span>';
  for (const option of document.querySelectorAll("[data-indicator-option]")) {
    option.checked = activeIndicator(option.dataset.indicatorOption);
  }
}
function setIndicator(id, enabled) {
  if (enabled) state.indicators.add(id);
  else state.indicators.delete(id);
  try {
    localStorage.setItem("terminal-indicators", JSON.stringify([...state.indicators]));
  } catch {}
  renderIndicators();
  applyIndicators();
}
function applyIndicators() {
  const bars = state.bars;
  for (const [name, series] of Object.entries(indicatorSeries)) {
    if (name === "ASSET REL") {
      if (activeIndicator("QQQ REL") && bars.length) {
        const base = bars[0].close || 1;
        series.setData(
          bars.map((b) => ({
            time: b.time,
            value: +((100 * b.close) / base).toFixed(2),
          })),
        );
      } else series.setData([]);
      continue;
    }
    if (!activeIndicator(name) || !bars.length) {
      series.setData([]);
      continue;
    }
    if (name.startsWith("SMA ")) {
      const n = Number(name.slice(4));
      series.setData(
        bars.flatMap((b, i) =>
          i + 1 >= n
            ? [
                {
                  time: b.time,
                  value: +(
                    bars
                      .slice(i - n + 1, i + 1)
                      .reduce((a, x) => a + x.close, 0) / n
                  ).toFixed(2),
                },
              ]
            : [],
        ),
      );
    } else if (name === "VWAP") {
      let pv = 0,
        vol = 0;
      series.setData(
        bars.flatMap((b) => {
          const v = Math.max(0, b.volume || 0),
            typical = (b.high + b.low + b.close) / 3;
          pv += typical * v;
          vol += v;
          return vol ? [{ time: b.time, value: +(pv / vol).toFixed(2) }] : [];
        }),
      );
    } else if (name === "QQQ REL") {
      loadComparison(bars, state.interval, state.selected);
    }
  }
  if (!bars.length) {
    $("#indicator-values").textContent = "Keine Kursdaten für Indikatoren.";
    return;
  }
  const closes = bars.map((b) => b.close),
    deltas = closes.slice(1).map((v, i) => v - closes[i]),
    changes = deltas.slice(-14),
    gains =
      changes.reduce((a, v) => a + Math.max(0, v), 0) / (changes.length || 1),
    losses =
      changes.reduce((a, v) => a + Math.max(0, -v), 0) / (changes.length || 1),
    rsi = losses === 0 ? 100 : 100 - 100 / (1 + gains / losses);
  const ranges = bars
    .slice(-14)
    .map((b, i) =>
      Math.max(
        b.high - b.low,
        i
          ? Math.abs(b.high - bars[Math.max(0, bars.length - 14) + i - 1].close)
          : 0,
        i
          ? Math.abs(b.low - bars[Math.max(0, bars.length - 14) + i - 1].close)
          : 0,
      ),
    );
  const atr = ranges.length
    ? ranges.reduce((a, v) => a + v, 0) / ranges.length
    : 0;
  const values = [];
  if (activeIndicator("RSI 14")) values.push(`RSI 14: ${changes.length < 14 ? "zu wenig Kursdaten" : gains === 0 && losses === 0 ? "50.0" : rsi.toFixed(1)}`);
  if (activeIndicator("ATR 14")) values.push(`ATR 14: ${ranges.length < 14 ? "zu wenig Kursdaten" : fmt(atr)}`);
  if (activeIndicator("VWAP") && !bars.some((bar) => bar.volume > 0)) values.push("VWAP: keine Volumendaten");
  for (const period of [20, 50, 200]) {
    if (activeIndicator(`SMA ${period}`) && bars.length < period) values.push(`SMA ${period}: zu wenig Kursdaten`);
  }
  $("#indicator-values").textContent = values.join("   ·   ");
}
async function loadComparison(bars, interval, symbol) {
  const series = indicatorSeries["QQQ REL"];
  if (symbol === "QQQ") {
    series.setData(
      bars.map((b) => ({
        time: b.time,
        value: +((100 * b.close) / (bars[0]?.close || b.close)).toFixed(2),
      })),
    );
    return;
  }
  let compare;
  try {
    const r = await fetch(`${API}/api/bars?symbol=QQQ&interval=${interval}`, {
      headers: authHeaders(),
    });
    if (!r.ok) throw new Error();
    compare = normalizeBars((await r.json()).bars || []);
  } catch {
    if (!demoAllowed()) {
      series.setData([]);
      return;
    }
    compare = mockBars("QQQ", interval);
  }
  if (
    symbol !== state.selected ||
    bars !== state.bars ||
    !activeIndicator("QQQ REL")
  )
    return;
  const base = compare[0]?.close || 1,
    aligned = new Map(compare.map((b) => [b.time, b.close]));
  series.setData(
    bars.map((b, i) => {
      const q =
        aligned.get(b.time) ??
        compare[Math.min(i, compare.length - 1)]?.close ??
        base;
      return { time: b.time, value: +((100 * q) / base).toFixed(2) };
    }),
  );
}
function authHeaders() {
  const token =
    localStorage.getItem("markt-token") ||
    location.hash.match(/token=([^&]+)/)?.[1];
  return token ? { Authorization: `Bearer ${decodeURIComponent(token)}` } : {};
}
function demoAllowed() {
  return !localStorage.getItem("markt-token") && !state.session?.user?.id;
}
function setMarketMode(mode) {
  const el = $("#market-mode");
  el.textContent = mode;
  el.classList.toggle("live", mode === "LIVE");
  el.classList.toggle("delayed", mode === "VERZÖGERT" || mode === "VERALTET");
  const connected = mode === "LIVE";
  $("#market-dot").classList.toggle("connected", connected);
  $("#connection-dot").classList.toggle("connected", connected);
}
function formatLocalTime(timestamp) {
  const date = new Date(timestamp);
  return new Intl.DateTimeFormat("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(date);
}
function relativeAge(seconds) {
  if (seconds < 60) return `vor ${seconds} s`;
  if (seconds < 3600) return `vor ${Math.floor(seconds / 60)} Min.`;
  return `vor ${Math.floor(seconds / 3600)} Std.`;
}
function renderQuoteStatus() {
  const quote = state.quoteEvents[state.selected];
  const label = $("#quote-meta");
  if (!quote) {
    const last = state.bars.at(-1);
    const timeMs = last
      ? typeof last.time === "number" ? last.time * 1000 : Date.parse(last.time)
      : NaN;
    label.textContent = Number.isFinite(timeMs)
      ? `${state.dataMode === "demo" ? "DEMO-BALKEN" : "BALKENZEIT"} ${formatLocalTime(timeMs)} · ${state.lastBarSource || "Kursdaten"}`
      : state.session?.user?.id && state.selected.endsWith("/USD")
        ? "LIVE-KURS WIRD ERWARTET"
        : state.dataMode === "demo" ? "SIMULIERTE KURSDATEN · DEMO" : "KURSZEIT —";
    if (state.session?.user?.id && state.selected.endsWith("/USD")) {
      setMarketMode(state.dataMode === "disconnected" ? "GETRENNT" : "API");
      $("#connection-label").textContent = state.streamConnected
        ? `ANGEMELDET · ${state.session.user.login} · WARTE AUF SPOT-KURS`
        : `ANGEMELDET · ${state.session.user.login} · GETRENNT`;
    } else if (state.dataMode === "demo") setMarketMode("DEMO");
    else if (state.dataMode === "api") setMarketMode("API");
    else setMarketMode("GETRENNT");
    return;
  }
  const age = Math.max(
    quote.ageSeconds || 0,
    Number.isFinite(quote.timeMs) ? Math.floor((Date.now() - quote.timeMs) / 1000) : 0,
    Math.floor((Date.now() - quote.receivedAt) / 1000) + (quote.ageSeconds || 0),
  );
  const stamp = formatLocalTime(quote.timeMs || quote.observedAt);
  const staleLimit = state.selected.endsWith("/USD") ? 20 : 35;
  const stale = quote.stale || age > staleLimit;
  label.textContent = `KURSZEIT ${stamp} · ${relativeAge(Math.max(0, age))} · ${quote.source || "API"}`;
  label.dateTime = new Date(quote.timeMs || quote.observedAt).toISOString();
  label.title = `Kurszeit ${stamp}; zuletzt vom Server beobachtet ${formatLocalTime(quote.observedAt)}.`;
  const mode = stale ? "VERALTET" : state.streamConnected ? "LIVE" : "GETRENNT";
  setMarketMode(mode);
  if (state.session?.user?.login) {
    $("#connection-label").textContent = `${state.session.user.login} · ${mode} · ${relativeAge(Math.max(0, age))}`;
  }
}
function setQuoteEvent(item) {
  const receivedAt = Date.now();
  const timeMs = Date.parse(item.priceTime || item.time || item.observedAt || "");
  const observedAt = item.observedAt || new Date(receivedAt).toISOString();
  const observedAtMs = Date.parse(observedAt);
  state.quoteEvents[item.symbol] = {
    timeMs: Number.isFinite(timeMs) ? timeMs : observedAtMs,
    observedAt: Number.isFinite(observedAtMs) ? observedAtMs : receivedAt,
    receivedAt,
    ageSeconds: Math.max(0, Number(item.ageSeconds) || 0),
    stale: Boolean(item.stale),
    source: item.priceSource || item.source || "API",
  };
}
function updateQuote(price, change) {
  state.prices[state.selected] = Number(price);
  $("#quote-price").textContent = fmt(price, state.selected);
  if (change !== undefined) state.changes[state.selected] = Number(change);
  const pct = change ?? state.changes[state.selected];
  if (pct === undefined) {
    $("#quote-change").textContent = "—";
    $("#quote-change").className = "quote-change";
    return;
  }
  const amount = (Number(price) * pct) / (100 + pct);
  $("#quote-change").innerHTML =
    `${pct >= 0 ? "+" : ""}${amount.toFixed(2)} <span>(${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)</span>`;
  $("#quote-change").className =
    `quote-change ${pct >= 0 ? "positive" : "negative"}`;
}
function drawWatchlist(filter = "") {
  const list = $("#watch-list");
  const focused = document.activeElement;
  const focusKind = focused?.matches("[data-remove]")
    ? "remove"
    : focused?.matches(".watch-row")
      ? "row"
      : null;
  const focusSymbol =
    focusKind === "remove"
      ? focused.dataset.remove
      : focusKind === "row"
        ? focused.dataset.symbol
        : "";
  const symbols = state.symbols.filter((s) =>
    `${s} ${names[s] || ""}`.toLowerCase().includes(filter.toLowerCase()),
  );
  $("#watch-count").textContent = state.symbols.length;
  list.innerHTML =
    symbols
      .map((s) => {
        const p = state.prices[s] ?? (demoAllowed() ? seed[s] : undefined),
          ch = state.changes[s];
        return `<div class="watch-row-shell ${s === state.selected ? "selected" : ""}"><button class="watch-row" data-symbol="${esc(s)}"><span class="watch-symbol"><i class="asset-dot ${s.includes("/") ? "crypto" : s === "NDX" || s === "QQQ" ? "index" : ""}"></i><span><b>${esc(s)}</b><small>${esc(names[s] || s.toUpperCase() + " INC.")}</small></span></span><span class="watch-price">${fmt(p, s)}</span><span class="watch-change ${ch == null ? "" : ch >= 0 ? "positive" : "negative"}">${ch == null ? "—" : `${ch > 0 ? "+" : ""}${ch.toFixed(2)}%`}</span></button><button class="remove-symbol" type="button" data-remove="${esc(s)}" aria-label="${esc(s)} aus der Watchlist entfernen" title="Aus Watchlist entfernen" ${state.watchEditing ? "" : "hidden"}>×</button></div>`;
      })
      .join("") || '<div class="empty-list">Kein Symbol gefunden.</div>';
  if (focusSymbol) {
    const selector = focusKind === "remove" ? "[data-remove]" : ".watch-row";
    const target = [...list.querySelectorAll(selector)].find(
      (el) => (el.dataset.remove || el.dataset.symbol) === focusSymbol,
    );
    target?.focus();
  }
}
function drawMovers() {
  const movers = state.symbols
    .filter((s) => Number.isFinite(state.changes[s]))
    .sort((a, b) => state.changes[b] - state.changes[a])
    .slice(0, 5);
  $("#movers").innerHTML = movers.length
    ? movers
        .map((s) => {
          const c = state.changes[s];
          const direction = c > 0 ? "positive" : c < 0 ? "negative" : "neutral";
          const mark = c > 0 ? "▲" : c < 0 ? "▼" : "•";
          return `<button class="mover-row" data-symbol="${esc(s)}"><span><b>${esc(s)}</b><small>${esc(names[s] || s)}</small></span><span class="mover-direction ${direction}" aria-label="${c > 0 ? "im Plus" : c < 0 ? "im Minus" : "unverändert"}">${mark}</span><b class="${direction}">${c > 0 ? "+" : ""}${c.toFixed(2)}%</b></button>`;
        })
        .join("")
    : '<div class="briefing-empty"><span>WATCHLIST-MOMENTUM</span><b>Noch keine Kursveränderungen</b><small>Werte erscheinen nach dem Laden von Kursdaten.</small></div>';
}
const newsDate = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });
const newsCache = new Map();
function renderNews() {
  const list = $("#news-list");
  if (!list) return;
  const news = state.news;
  const message = news?.message || "Nachrichten werden geladen …";
  const yahooSymbol = state.selected === "NDX" ? "^NDX" : state.selected.replace("/", "-");
  $("#news-symbol").textContent = state.selected;
  $('[data-action="refresh-news"]').hidden = !state.session?.user?.id || news?.loading;
  list.innerHTML = news?.items?.length
    ? news.items.map(({ url, headline, source, publishedAt }) =>
        `<article class="news-item"><span class="news-time">${esc(source)} · ${esc(newsDate.format(new Date(publishedAt)))}</span><a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><b>${esc(headline)}</b> ↗</a></article>`,
      ).join("")
    : `<div class="news-status">${esc(message)}${news?.loading ? "" : `<a href="https://finance.yahoo.com/quote/${encodeURIComponent(yahooSymbol)}/news/" target="_blank" rel="noopener noreferrer">Bei Yahoo Finance öffnen ↗</a>`}</div>`;
}
async function loadNews({ refresh = false } = {}) {
  const symbol = state.selected;
  if (!state.session?.user?.id) {
    state.news = { message: "Anmelden, um aktuelle Nachrichten zum Symbol zu sehen." };
    renderNews();
    return;
  }
  const cached = newsCache.get(symbol);
  if (!refresh && cached && Date.now() - cached.at < 120_000) {
    state.news = cached;
    renderNews();
    return;
  }
  const request = { loading: true };
  state.news = request;
  renderNews();
  try {
    const response = await fetch(`${API}/api/news?symbol=${encodeURIComponent(symbol)}`, {
      headers: authHeaders(),
      signal: AbortSignal.timeout(8000),
    });
    const data = await response.json();
    if (data.code === "news_not_configured") {
      if (state.news === request) state.news = { message: "Der Nachrichtenanbieter ist noch nicht eingerichtet." };
      renderNews();
      return;
    }
    if (!response.ok) throw new Error();
    const items = data.items.filter((item) => typeof item.url === "string" && /^https?:\/\//i.test(item.url) && Number.isFinite(Date.parse(item.publishedAt)));
    const result = { items, at: Date.now(), message: "Keine aktuellen Meldungen zu diesem Symbol gefunden." };
    if (newsCache.size >= 32) newsCache.delete(newsCache.keys().next().value);
    newsCache.set(symbol, result);
    if (state.news === request) state.news = result;
  } catch {
    if (state.news === request) state.news = { message: "Der Nachrichtenfeed ist derzeit nicht erreichbar." };
  }
  renderNews();
}
function renderView(view) {
  state.view = view;
  document
    .querySelectorAll(".nav-item")
    .forEach((b) => {
      const active = b.dataset.view === view;
      b.classList.toggle("active", active);
      if (active) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
  $(".workspace").classList.toggle("splc-mode", view === "splc");
  $(".workspace").classList.toggle("research-mode", view === "research");
  $("#splc-workspace").hidden = view !== "splc";
  if (view === "copilot") {
    $("#right-column").innerHTML = rightDefault;
    drawMovers();
    renderNews();
    syncCopilotSymbols();
    openChat();
    return;
  }
  if (view === "chart") {
    $("#right-column").innerHTML = rightDefault;
    drawMovers();
    renderNews();
    syncCopilotSymbols();
    return;
  }
  if (view === "splc") renderSPLC();
  if (view === "research") {
    $("#right-column").innerHTML = rightDefault;
    renderResearch();
  }
}
const rightDefault = $("#right-column").innerHTML;
function syncCopilotSymbols() {
  const symbol = state.selected;
  const prompt = $("#copilot-symbol-prompt");
  if (prompt) {
    prompt.textContent = `${symbol} analysieren`;
    prompt.dataset.prompt = `Was bewegt ${symbol} heute?`;
  }
  const riskPrompt = $("#chat-risk-prompt");
  if (riskPrompt) {
    riskPrompt.textContent = `Welche Risiken gibt es für ${symbol}?`;
    riskPrompt.dataset.prompt = `Was sind die wichtigsten Risiken für ${symbol}?`;
  }
}
function matchesEntity(value, symbol) {
  const needle = String(value || "").toUpperCase(),
    candidates = [symbol, names[symbol] || ""].map((v) => v.toUpperCase());
  return candidates.some(
    (alias) =>
      needle.includes(alias) ||
      alias
        .split(/\s+/)
        .filter((w) => w.length > 3)
        .some((word) => needle.includes(word)),
  );
}
function symbolForEntity(company) {
  const upper = String(company || "").toUpperCase();
  return (
    Object.entries(entitySymbols).find(
      ([key]) => upper.includes(key) || key.includes(upper),
    )?.[1] ||
    Object.entries(names).find(
      ([, name]) =>
        upper.includes(name.toUpperCase()) ||
        name.toUpperCase().includes(upper),
    )?.[0] ||
    ""
  );
}
function renderSPLC() {
  const symbol = state.selected,
    title = names[symbol] || symbol;
  const rows = state.supply
    .filter(
      (x) =>
        matchesEntity(x.supplier, symbol) ||
        matchesEntity(x.customer, symbol) ||
        String(x.supplierSymbol || "").toUpperCase() === symbol ||
        String(x.customerSymbol || "").toUpperCase() === symbol,
    )
    .slice(0, 50);
  const suppliers = rows.filter(
    (x) =>
      !matchesEntity(x.supplier, symbol) &&
      (matchesEntity(x.customer, symbol) ||
        String(x.customerSymbol || "").toUpperCase() === symbol),
  );
  const customers = rows.filter(
    (x) =>
      !matchesEntity(x.customer, symbol) &&
      (matchesEntity(x.supplier, symbol) ||
        String(x.supplierSymbol || "").toUpperCase() === symbol),
  );
  const card = (item, company, role) => {
    const next = symbolForEntity(company);
    return `<article class="supply-node"><button class="node-company" ${next ? `data-symbol="${esc(next)}"` : "disabled"}><span>${esc(company || "Unbekannt")}</span><b aria-hidden="true">→</b></button><span class="node-role">${esc(item.role || role || "")}</span>${item.metric ? `<p>${esc(item.metric)}</p>` : ""}<span class="node-period">${esc(item.period || "ZEITRAUM NICHT ANGEGEBEN")}</span>${item.source?.url ? `<a href="${esc(item.source.url)}" target="_blank" rel="noreferrer">${esc(item.source.title || "Quelle")} ↗</a>` : '<span class="source-missing">Keine Quelle verknüpft</span>'}</article>`;
  };
  const empty = (label) =>
    `<div class="supply-empty"><span class="empty-dash">—</span><b>Keine ${label} erfasst</b><small>Für diese Richtung liegen derzeit keine verknüpften Belege vor.</small></div>`;
  $("#splc-workspace").innerHTML =
    `<section class="splc-column"><div class="splc-column-heading"><span class="eyebrow">VORGELAGERTE LIEFERKETTE</span><h2>Zulieferer <span>${suppliers.length}</span></h2></div><div class="supply-list">${suppliers.length ? suppliers.map((x) => card(x, x.supplier, x.role)).join("") : empty("Zulieferer")}</div></section><section class="splc-company"><div class="company-kicker">SUPPLY CHAIN INTELLIGENCE</div><div class="company-monogram">${esc(symbol.replace(/[^A-Z]/g, "").slice(0, 2) || "CO")}</div><span class="company-symbol">${esc(symbol)}</span><h1>${esc(title)}</h1><p>Belegte Geschäftsbeziehungen aus veröffentlichten Quellen. Klicke auf einen verbundenen Teilnehmer, um die Lieferkette um dieses Unternehmen neu anzuordnen.</p><div class="company-counts"><div><b>${suppliers.length}</b><span>ZULIEFERER</span></div><i></i><div><b>${customers.length}</b><span>KUNDEN</span></div></div><span class="company-footnote">${rows.length} BEZIEHUNGEN · ${rows.filter((x) => x.source?.url).length} MIT QUELLE</span></section><section class="splc-column"><div class="splc-column-heading"><span class="eyebrow">NACHGELAGERTE LIEFERKETTE</span><h2>Kunden <span>${customers.length}</span></h2></div><div class="supply-list">${customers.length ? customers.map((x) => card(x, x.customer, x.role)).join("") : empty("Kunden")}</div></section>`;
}
function renderResearch() {
  const items = state.briefs;
  $("#right-column").innerHTML =
    `<section class="panel directory-panel"><div class="side-heading"><div><span class="eyebrow">MARKT-RESEARCH</span><h3>Briefings &amp; Analysen</h3></div><span class="beta">${items.length} EINTRÄGE</span></div><p class="directory-intro">Aktuelle Marktberichte mit Symbolbezug und Quellenverweisen.</p>${items.length ? items.map((x) => `<article class="directory-item"><span class="news-time">${esc(x.date || "HEUTE")} ${x.symbols?.length ? " · " + esc(x.symbols.join(", ")) : ""}</span><b>${esc(x.title)}</b><p>${esc(x.text || "")}</p><div class="source-links">${(x.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noreferrer">${esc(s.title || "Quelle")} ↗</a>`).join("")}</div></article>`).join("") : `<div class="directory-empty"><b>Keine Research-Briefings verfügbar</b><span>Veröffentlichte Marktanalysen werden hier zusammengefasst.</span></div>`}</section>`;
}
function persistWatchlist() {
  if (state.session?.user?.id)
    fetch(`${API}/api/watchlist`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ symbols: state.symbols }),
    }).catch(() => toast("Watchlist konnte nicht synchronisiert werden."));
}
function venueLabel(symbol) {
  if (symbol === "NDX") return "FRED";
  if (symbol.endsWith("/USD")) return "KRAKEN";
  return "US-AKTIEN";
}
function selectSymbol(symbol) {
  symbol = symbol.trim().toUpperCase();
  if (!symbol) return;
  if (!/^(?:[A-Z][A-Z0-9.-]{0,9}|(?:BTC|ETH)\/USD|NDX)$/.test(symbol)) {
    toast("Symbol " + symbol + " nicht in der Watchlist");
    return;
  }
  names[symbol] ||= symbol;
  if (demoAllowed() && !(symbol in seed))
    seed[symbol] = 100 + Math.random() * 90;
  state.selected = symbol;
  if (symbol === "NDX" && !["1d", "1w"].includes(state.interval)) {
    state.interval = "1d";
    document
      .querySelectorAll("[data-interval]")
      .forEach((x) =>
        x.classList.toggle("selected", x.dataset.interval === "1d"),
      );
    toast("NDX ist nur täglich oder wöchentlich verfügbar.");
  }
  $("#ticker-title").textContent = names[symbol] || symbol;
  $("#venue").textContent = venueLabel(symbol);
  $("#ticker-icon").textContent =
    symbol.replace(/[^A-Z]/g, "").slice(0, 1) || "$";
  $("#ticker-sub").textContent =
    `${symbol} · ${(names[symbol] || symbol).toUpperCase()}`;
  syncCopilotSymbols();
  const price =
    state.prices[symbol] ?? (demoAllowed() ? seed[symbol] : undefined);
  if (price !== undefined) updateQuote(price);
  else {
    $("#quote-price").textContent = "—";
    $("#quote-change").textContent = "—";
  }
  drawWatchlist($("#watch-filter").value);
  $("#chat-context").textContent =
    `${symbol} · ${state.interval.toUpperCase()}`;
  renderQuoteStatus();
  loadBars();
  void loadNews();
  if (state.view === "splc") renderSPLC();
  connectStream();
}
let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}
function openChat() {
  $("#chat-context").textContent =
    `${state.selected} · ${state.interval.toUpperCase()}`;
  $("#chat-dialog").showModal();
}
function appendMessage(role, text) {
  const div = document.createElement("div");
  div.className = `chat-message ${role}`;
  div.innerHTML = `<span>${role === "user" ? "DU" : "✳ COPILOT"}</span><p>${esc(text)}</p>`;
  $("#chat-body").append(div);
  $("#chat-body").scrollTo({ top: $("#chat-body").scrollHeight });
  return div.querySelector("p");
}
async function sendChat(message) {
  if (!message.trim()) return;
  $(".chat-welcome")?.remove();
  appendMessage("user", message);
  $("#chat-input").value = "";
  const target = appendMessage("assistant", "");
  target.textContent = "Denke nach …";
  try {
    const res = await fetch(`${API}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({
        message,
        symbol: state.selected,
        interval: state.interval,
      }),
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    target.textContent = "";
    const reader = res.body.getReader(),
      decoder = new TextDecoder();
    let buf = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const line of lines)
        if (line.startsWith("data:")) {
          const raw = line.slice(5).trim();
          if (!raw || raw === "[DONE]") continue;
          try {
            const packet = JSON.parse(raw);
            if (packet.error)
              target.textContent = `Recherche nicht verfügbar: ${packet.error}`;
            else if (packet.text) {
              if (target.textContent.startsWith("Recherche nicht verfügbar:"))
                target.textContent = "";
              target.textContent += packet.text;
            }
          } catch {
            target.textContent += raw;
          }
        }
    }
    if (!target.textContent.trim())
      target.textContent =
        "Die Anfrage wurde beendet, ohne eine Antwort zurückzugeben.";
  } catch (error) {
    target.textContent = state.session?.user?.id
      ? `Copilot konnte die Anfrage nicht beantworten (${error.message}). Bitte versuche es erneut.`
      : demoAllowed()
        ? "Demo-Modus: Für Copilot-Antworten zuerst anmelden und die Verbindung einrichten."
        : "Anmeldung oder Verbindung prüfen. Dies ist keine Anlageberatung.";
  }
}
function connectStream() {
  if (!API || !state.session?.user?.id) return;
  state.stream?.abort();
  state.streamConnected = false;
  renderQuoteStatus();
  const controller = new AbortController();
  state.stream = controller;
  const token = localStorage.getItem("markt-token");
  const watched = [...new Set([...state.symbols, state.selected])];
  const symbols =
    state.interval === "1d" || state.interval === "1w"
      ? watched
      : watched.filter((s) => s !== "NDX");
  if (!symbols.length) return;
  const url = `${API}/api/stream?symbols=${encodeURIComponent(symbols.join(","))}&interval=${state.interval}`;
  (async () => {
    let delay = 1200;
    while (!controller.signal.aborted) {
      try {
        const res = await fetch(url, {
          headers: token
            ? { Authorization: `Bearer ${decodeURIComponent(token)}` }
            : {},
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
        delay = 1200;
        state.streamConnected = true;
        renderQuoteStatus();
        if (!state.quoteEvents[state.selected]) {
          $("#connection-label").textContent =
            `ANGEMELDET · ${state.session.user.login}`;
        }
        const reader = res.body.getReader(),
          decoder = new TextDecoder();
        let buffer = "";
        while (!controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop();
          for (const chunk of chunks) {
            const line = chunk.split("\n").find((x) => x.startsWith("data:"));
            if (!line) continue;
            try {
              const item = JSON.parse(line.slice(5).trim());
              if (!item.symbol) continue;
              const hasPrice = Number.isFinite(Number(item.price));
              const isCrypto = item.symbol.endsWith("/USD");
              const isQuote = item.type === "quote" ||
                (hasPrice && !isCrypto) ||
                (!item.type && hasPrice && !item.bar);
              if (isQuote && hasPrice) {
                state.prices[item.symbol] = Number(item.price);
                setQuoteEvent(item);
                if (item.symbol === state.selected) {
                  const chartBar = item.bar && item.interval === state.interval
                    ? normalizeBars([item.bar])[0]
                    : undefined;
                  const lastBar = state.bars.at(-1);
                  const reference = chartBar && lastBar?.time === chartBar.time
                    ? state.bars.at(-2)
                    : lastBar;
                  const change = reference?.close
                    ? (Number(item.price) / reference.close - 1) * 100
                    : undefined;
                  updateQuote(Number(item.price), change);
                  renderQuoteStatus();
                }
                drawWatchlist($("#watch-filter").value);
                drawMovers();
              }
              const bar = item.bar ? normalizeBars([item.bar])[0] : undefined;
              if (
                item.symbol === state.selected &&
                bar &&
                item.interval === state.interval &&
                (item.type === "bar" || isQuote || !item.type)
              ) {
                const last = state.bars.at(-1);
                if (last?.time === bar.time)
                  state.bars[state.bars.length - 1] = bar;
                else state.bars.push(bar);
                candles.update(bar);
                volumeSeries.update({
                  time: bar.time,
                  value: bar.volume || 0,
                  color:
                    bar.close >= bar.open
                      ? "rgba(11,134,96,.2)"
                      : "rgba(200,55,85,.2)",
                });
                drawWatchlist($("#watch-filter").value);
                drawMovers();
                applyIndicators();
              }
            } catch {}
          }
        }
        if (!controller.signal.aborted) {
          state.streamConnected = false;
          renderQuoteStatus();
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay = Math.min(delay * 1.7, 15000);
        }
      } catch (err) {
        if (controller.signal.aborted) break;
        state.streamConnected = false;
        renderQuoteStatus();
        $("#connection-label").textContent =
          `ANGEMELDET · ${state.session.user.login} · GETRENNT`;
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * 1.7, 15000);
      }
    }
  })();
}
async function loadStatic() {
  try {
    const [b, s] = await Promise.all([
      fetch("./briefings.json"),
      fetch("./supply-chain.json"),
    ]);
    if (b.ok) state.briefs = await b.json();
    if (s.ok) state.supply = await s.json();
  } catch {}
}
async function init() {
  if (location.hash.includes("token=")) {
    const token = location.hash.match(/token=([^&]+)/)?.[1];
    if (token) localStorage.setItem("markt-token", decodeURIComponent(token));
    history.replaceState(null, "", location.pathname + location.search);
  }
  initChart();
  renderIndicators();
  await loadStatic();
  try {
    const res = await fetch(`${API}/api/session`, { headers: authHeaders() });
    if (res.ok) state.session = await res.json();
  } catch {}
  if (state.session?.user?.id) {
    const user = state.session.user;
    state.symbols = [];
    $("#profile").textContent = (user.name || user.login || "U")
      .slice(0, 1)
      .toUpperCase();
    $("#profile").title = user.name || user.login || "Angemeldet";
    $("#profile").setAttribute("aria-label", `Angemeldet als ${user.login}`);
    $("#connection-label").textContent = `ANGEMELDET · ${user.login}`;
    try {
      const res = await fetch(`${API}/api/watchlist`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        const payload = await res.json(),
          symbols = Array.isArray(payload) ? payload : payload.symbols;
        if (Array.isArray(symbols)) {
          state.symbols = symbols;
          symbols.forEach((s) => {
            names[s] ||= s;
          });
          if (symbols.length && !symbols.includes(state.selected))
            state.selected = symbols[0];
        }
      }
    } catch {}
  }
  if (authHeaders().Authorization && !state.session?.user?.id)
    $("#connection-label").textContent = "ANMELDUNG ODER SITZUNG ABGELAUFEN";
  $("#ticker-title").textContent = names[state.selected] || state.selected;
  $("#venue").textContent = venueLabel(state.selected);
  $("#ticker-icon").textContent =
    state.selected.replace(/[^A-Z]/g, "").slice(0, 1) || "$";
  $("#ticker-sub").textContent =
    `${state.selected} · ${(names[state.selected] || state.selected).toUpperCase()}`;
  $("#chat-context").textContent =
    `${state.selected} · ${state.interval.toUpperCase()}`;
  drawWatchlist();
  drawMovers();
  void loadNews();
  loadBars();
  if (state.session?.user?.id) connectStream();
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-remove]")) return;
  const interval = e.target.closest("[data-interval]");
  if (interval) {
    if (
      state.selected === "NDX" &&
      !["1d", "1w"].includes(interval.dataset.interval)
    ) {
      toast("NDX ist nur täglich oder wöchentlich verfügbar.");
      return;
    }
    state.interval = interval.dataset.interval;
    document
      .querySelectorAll("[data-interval]")
      .forEach((x) => x.classList.toggle("selected", x === interval));
    $("#chat-context").textContent =
      `${state.selected} · ${state.interval.toUpperCase()}`;
    loadBars();
    connectStream();
    return;
  }
  const symbol = e.target.closest("[data-symbol]");
  if (symbol) {
    selectSymbol(symbol.dataset.symbol);
    return;
  }
  const view = e.target.closest("[data-view]");
  if (view) {
    renderView(view.dataset.view);
    return;
  }
  const prompt = e.target.closest("[data-prompt]");
  if (prompt) {
    openChat();
    $("#chat-input").value = prompt.dataset.prompt;
    setTimeout(() => sendChat(prompt.dataset.prompt), 180);
    return;
  }
  const cmd = e.target.closest("[data-command]");
  if (cmd) {
    $("#command-input").value = cmd.dataset.command;
    runCommand(cmd.dataset.command);
    return;
  }
  const indicator = e.target.closest("[data-indicator]");
  if (indicator) {
    setIndicator(indicator.dataset.indicator, false);
    $(".mini-heading [data-action='indicator']").focus();
    return;
  }
  const action = e.target.closest("[data-action]")?.dataset.action;
  if (action === "login") {
    if (state.session?.user?.id)
      toast(`Angemeldet als ${state.session.user.login}`);
    else if (API) location.href = `${API}/api/login`;
    else toast("API-Adresse fehlt. VITE_API_URL konfigurieren.");
  }
  if (action === "search") {
    $("#command-dialog").showModal();
  }
  if (action === "add") {
    $("#add-dialog").showModal();
  }
  if (action === "edit-watch") {
    state.watchEditing = !state.watchEditing;
    e.target.closest("[data-action]").textContent =
      state.watchEditing ? "Fertig" : "Bearbeiten";
    drawWatchlist($("#watch-filter").value);
  }
  if (action === "star") {
    if (!state.symbols.includes(state.selected))
      state.symbols.unshift(state.selected);
    else toast(`${state.selected} ist bereits in der Watchlist`);
    drawWatchlist();
    persistWatchlist();
    connectStream();
  }
  if (action === "indicator") $("#indicator-dialog").showModal();
  if (action === "close-indicators") $("#indicator-dialog").close();
  if (action === "refresh-news") void loadNews({ refresh: true });
  if (action === "fullscreen") {
    const expanded = $(".chart-panel").classList.toggle("expanded");
    const button = e.target.closest("[data-action='fullscreen']");
    const label = expanded ? "Chart verkleinern" : "Chart vergrößern";
    button.setAttribute("aria-pressed", String(expanded));
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML = icon(expanded ? "collapse" : "expand");
  }
  if (action === "close-add") $("#add-dialog").close();
  if (action === "close-chat") $("#chat-dialog").close();
  if (action === "close-command") $("#command-dialog").close();
});
function runCommand(v) {
  $("#command-dialog").close();
  const val = v.trim();
  if (/^(RESEARCH|NEWS)$/i.test(val)) return renderView("research");
  if (/^SPLC$/i.test(val)) return renderView("splc");
  selectSymbol(val);
}
document.addEventListener("click", (e) => {
  const rm = e.target.closest("[data-remove]");
  if (!rm) return;
  const symbol = rm.dataset.remove;
  const rows = [...document.querySelectorAll("#watch-list .watch-row")];
  const oldIndex = rows.findIndex((row) => row.nextElementSibling === rm);
  state.symbols = state.symbols.filter((x) => x !== symbol);
  drawWatchlist($("#watch-filter").value);
  persistWatchlist();
  connectStream();
  toast(`${symbol} entfernt`);
  const remaining = [...document.querySelectorAll("#watch-list .watch-row")];
  (remaining[Math.min(oldIndex, remaining.length - 1)] || $("#watch-filter")).focus();
});
$("#indicator-dialog").addEventListener("change", (e) => {
  if (e.target.matches("[data-indicator-option]")) setIndicator(e.target.dataset.indicatorOption, e.target.checked);
});
$("#watch-filter").addEventListener("input", (e) =>
  drawWatchlist(e.target.value),
);
$("#command-form").addEventListener("submit", (e) => {
  e.preventDefault();
  runCommand($("#command-input").value);
});
$("#add-input").addEventListener("input", (e) => e.target.setCustomValidity(""));
$("#add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const s = $("#add-input").value.trim().toUpperCase();
  if (!/^(?:[A-Z][A-Z0-9.-]{0,9}|(?:BTC|ETH)\/USD|NDX)$/.test(s)) {
    const input = $("#add-input");
    input.setCustomValidity("Bitte ein gültiges Börsensymbol eingeben.");
    input.reportValidity();
    return;
  }
  if (!state.symbols.includes(s)) state.symbols.unshift(s);
  if (demoAllowed() && !(s in seed)) seed[s] = 100 + Math.random() * 90;
  names[s] ||= s;
  $("#add-dialog").close();
  $("#add-input").value = "";
  drawWatchlist();
  selectSymbol(s);
  persistWatchlist();
  connectStream();
  toast(`${s} zur Watchlist hinzugefügt`);
});
$("#chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  sendChat($("#chat-input").value);
});
if (!("closedBy" in HTMLDialogElement.prototype)) {
  for (const dialog of document.querySelectorAll("dialog[closedby='any']")) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right ||
          event.clientY < top || event.clientY > bottom) dialog.close();
    });
  }
}
document.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)
  ) {
    e.preventDefault();
    $("#command-dialog").showModal();
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    $("#watch-filter").focus();
  }
});
setInterval(() => {
  const d = new Date();
  $("#clock").textContent =
    new Intl.DateTimeFormat("de-DE", {
      timeZone: "America/New_York",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d) + " ET";
  renderQuoteStatus();
}, 1000);
init();
