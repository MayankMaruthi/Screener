/* S&P 500 Screener — static + GitHub Pages friendly */

const FIN_URL =
  "https://raw.githubusercontent.com/datasets/s-and-p-500-companies-financials/master/data/constituents-financials.csv";

const CON_URL =
  "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv";

const FALLBACK_JSON = "fallback.json";

const el = (id) => document.getElementById(id);

const state = {
  all: [],
  view: [],
  sortKey: "symbol",
  sortDir: "asc",
  watch: new Set()
};

function parseCSV(text) {
  const rows = [];
  let i = 0, field = "", row = [], inQuotes = false;

  const pushField = () => { row.push(field); field = ""; };
  const pushRow = () => { rows.push(row); row = []; };

  while (i < text.length) {
    const c = text[i];

    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }

    if (c === '"') { inQuotes = true; i++; continue; }
    if (c === ",") { pushField(); i++; continue; }

    if (c === "\n") {
      pushField(); pushRow(); i++;
      if (text[i] === "\r") i++;
      continue;
    }
    if (c === "\r") { i++; continue; }

    field += c; i++;
  }

  if (field.length || row.length) {
    pushField(); pushRow();
  }

  return rows;
}

const numOrNull = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s.replaceAll(",", ""));
  return Number.isFinite(n) ? n : null;
};

function normalizeConstituentsCSV(csvText) {
  const table = parseCSV(csvText.trim());
  const header = table[0].map(h => (h || "").trim());

  const idx = (name) => header.findIndex(h => h.toLowerCase() === name.toLowerCase());
  const pick = (...names) => {
    for (const n of names) {
      const i = idx(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const iSymbol = pick("Symbol");
  const iSector = pick("GICS Sector", "Sector");
  const iIndustry = pick("GICS Sub-Industry", "Industry");

  const map = new Map();
  for (let r = 1; r < table.length; r++) {
    const row = table[r];
    const symbol = (row[iSymbol] || "").trim().toUpperCase();
    if (!symbol) continue;
    map.set(symbol, {
      sector: (iSector !== -1 ? (row[iSector] || "").trim() : ""),
      industry: (iIndustry !== -1 ? (row[iIndustry] || "").trim() : "")
    });
  }
  return map;
}

function normalizeFinancialsCSV(csvText) {
  const table = parseCSV(csvText.trim());
  const header = table[0].map(h => (h || "").trim());

  const idx = (name) => header.findIndex(h => h.toLowerCase() === name.toLowerCase());
  const pick = (...names) => {
    for (const n of names) {
      const i = idx(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const iSymbol = pick("Symbol");
  const iName = pick("Name", "Security");
  const iMC = pick("Market Cap", "MarketCap");
  const iPE = pick("Price/Earnings", "P/E", "PE");
  const iDY = pick("Dividend Yield");
  const iEPS = pick("Earnings/Share");
  const iPB = pick("Price/Book", "P/B", "PB");

  const out = [];
  for (let r = 1; r < table.length; r++) {
    const row = table[r];
    const symbol = (row[iSymbol] || "").trim().toUpperCase();
    const name = (row[iName] || "").trim();
    if (!symbol || !name) continue;

    const mcRaw = iMC !== -1 ? numOrNull(row[iMC]) : null;
    const marketCapB = mcRaw === null ? null : (mcRaw / 1e9);

    out.push({
      symbol,
      name,

      // Will be merged in from constituents CSV
      sector: "",
      industry: "",

      marketCapB,
      pe: (iPE !== -1 ? numOrNull(row[iPE]) : null),
      pb: (iPB !== -1 ? numOrNull(row[iPB]) : null),
      dividendYield: (iDY !== -1 ? numOrNull(row[iDY]) : null),
      eps: (iEPS !== -1 ? numOrNull(row[iEPS]) : null),
      // Not available in free dataset
      roe: null,
      roce: null,
      debtToEq: null,
      opMargin: null,
      netMargin: null
    });
  }

  // Dedup
  const seen = new Set();
  return out.filter(x => (seen.has(x.symbol) ? false : (seen.add(x.symbol), true)));
}

function mergeMeta(finRows, metaMap) {
  return finRows.map(r => {
    const meta = metaMap.get(r.symbol);
    return {
      ...r,
      sector: meta?.sector || r.sector || "—",
      industry: meta?.industry || r.industry || "—"
    };
  });
}

function fmtNum(x) {
  if (x === null || x === undefined || x === "") return "—";
  const n = Number(x);
  if (Number.isNaN(n)) return "—";
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function loadWatchlist() {
  try {
    const raw = localStorage.getItem("sp500_watch") || "[]";
    state.watch = new Set(JSON.parse(raw));
  } catch {
    state.watch = new Set();
  }
}
function saveWatchlist() {
  localStorage.setItem("sp500_watch", JSON.stringify([...state.watch].sort()));
}

function setStatus(kind, text, meta) {
  const dot = el("statusDot");
  dot.classList.remove("ok", "warn", "bad");
  dot.classList.add(kind);
  el("statusText").textContent = text;
  el("statusMeta").textContent = meta || "";
}

async function fetchText(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}
async function fetchJSON(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

function populateFilters() {
  const sectors = [...new Set(state.all.map(x => x.sector).filter(s => s && s !== "—"))].sort();
  const industries = [...new Set(state.all.map(x => x.industry).filter(s => s && s !== "—"))].sort();

  el("sector").innerHTML =
    '<option value="">All sectors</option>' +
    sectors.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");

  el("industry").innerHTML =
    '<option value="">All industries</option>' +
    industries.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
}

function getFilters() {
  return {
    q: el("q").value.trim().toLowerCase(),
    sector: el("sector").value,
    industry: el("industry").value,
    peMin: el("peMin").value === "" ? null : Number(el("peMin").value),
    peMax: el("peMax").value === "" ? null : Number(el("peMax").value),
    mcMin: el("mcMin").value === "" ? null : Number(el("mcMin").value),
    deMax: el("deMax").value === "" ? null : Number(el("deMax").value),
  };
}

function matchesNum(val, min, max) {
  if (min === null && max === null) return true;
  if (val === null || val === undefined || val === "") return false;
  const n = Number(val);
  if (Number.isNaN(n)) return false;
  if (min !== null && n < min) return false;
  if (max !== null && n > max) return false;
  return true;
}

function apply() {
  const f = getFilters();

  state.view = state.all.filter(x => {
    if (f.q) {
      const hay = `${x.symbol} ${x.name}`.toLowerCase();
      if (!hay.includes(f.q)) return false;
    }
    if (f.sector && x.sector !== f.sector) return false;
    if (f.industry && x.industry !== f.industry) return false;

    if (!matchesNum(x.pe, f.peMin, f.peMax)) return false;
    if (!matchesNum(x.marketCapB, f.mcMin, null)) return false;

    // D/E not available here; ignore filter unless you add that data later
    return true;
  });

  sortView();
  render();
}

function sortView() {
  const key = state.sortKey;
  const dir = state.sortDir;
  const sgn = dir === "asc" ? 1 : -1;

  state.view.sort((a, b) => {
    const va = a[key];
    const vb = b[key];

    const aNull = (va === null || va === undefined || va === "");
    const bNull = (vb === null || vb === undefined || vb === "");
    if (aNull && bNull) return 0;
    if (aNull) return 1;
    if (bNull) return -1;

    const na = Number(va), nb = Number(vb);
    const bothNum = !Number.isNaN(na) && !Number.isNaN(nb);
    if (bothNum) return (na - nb) * sgn;

    return String(va).localeCompare(String(vb)) * sgn;
  });

  el("sortLabel").textContent = key.toUpperCase();
}

function renderWatchlist() {
  const wrap = el("watchlist");
  const items = [...state.watch].sort();
  if (!items.length) {
    wrap.innerHTML = '<div class="hint small">No watchlist items yet.</div>';
    return;
  }
  wrap.innerHTML = items.map(sym => `<span class="pill" data-watch="${escapeHtml(sym)}">${escapeHtml(sym)}</span>`).join("");
  wrap.querySelectorAll("[data-watch]").forEach(node => {
    node.addEventListener("click", () => {
      el("q").value = node.getAttribute("data-watch");
      apply();
    });
  });
}

function render() {
  el("totalCount").textContent = String(state.all.length);
  el("matchCount").textContent = String(state.view.length);

  const tbody = el("tbody");
  tbody.innerHTML = state.view.slice(0, 500).map(x => {
    const starActive = state.watch.has(x.symbol) ? "active" : "";
    return `
      <tr>
        <td class="col-star">
          <div class="star ${starActive}" data-star="${escapeHtml(x.symbol)}" title="Toggle watchlist">★</div>
        </td>
        <td><span class="pill">${escapeHtml(x.symbol)}</span></td>
        <td>${escapeHtml(x.name)}</td>
        <td>${escapeHtml(x.sector || "—")}</td>
        <td>${escapeHtml(x.industry || "—")}</td>
        <td class="num">${fmtNum(x.marketCapB)}</td>
        <td class="num">${fmtNum(x.pe)}</td>
        <td class="num">${fmtNum(x.pb)}</td>
        <td class="num">${fmtNum(x.dividendYield)}</td>
        <td class="num">${fmtNum(x.eps)}</td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="10" class="loadingrow">No results. Try changing filters.</td></tr>`;

  tbody.querySelectorAll("[data-star]").forEach(btn => {
    btn.addEventListener("click", () => {
      const sym = btn.getAttribute("data-star");
      if (state.watch.has(sym)) state.watch.delete(sym);
      else state.watch.add(sym);
      saveWatchlist();
      renderWatchlist();
      btn.classList.toggle("active");
    });
  });
}

function bindUI() {
  ["q", "sector", "industry", "peMin", "peMax", "mcMin", "deMax"].forEach(id => {
    el(id).addEventListener("input", apply);
    el(id).addEventListener("change", apply);
  });

  document.querySelectorAll("th.is-sort").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.getAttribute("data-key");
      if (!key) return;
      if (state.sortKey === key) state.sortDir = (state.sortDir === "asc" ? "desc" : "asc");
      else { state.sortKey = key; state.sortDir = "asc"; }
      sortView();
      render();
    });
  });

  el("btnReset").addEventListener("click", () => {
    el("q").value = "";
    el("sector").value = "";
    el("industry").value = "";
    el("peMin").value = "";
    el("peMax").value = "";
    el("mcMin").value = "";
    el("deMax").value = "";
    state.sortKey = "symbol";
    state.sortDir = "asc";
    apply();
  });

  el("btnExport").addEventListener("click", () => {
    const cols = ["symbol", "name", "sector", "industry", "marketCapB", "pe", "pb"];
    const lines = [
      cols.join(","),
      ...state.view.map(x => cols.map(k => csvCell(x[k])).join(","))
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "sp500_screener_export.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  });
}

function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (s.includes('"') || s.includes(",") || s.includes("\n")) {
    return '"' + s.replaceAll('"', '""') + '"';
  }
  return s;
}

async function loadData() {
  setStatus("warn", "Loading data…", "Fetching financials + industry map");

  try {
    // Load both and merge
    const [finText, conText] = await Promise.all([fetchText(FIN_URL), fetchText(CON_URL)]);
    const finRows = normalizeFinancialsCSV(finText);
    const metaMap = normalizeConstituentsCSV(conText);

    state.all = mergeMeta(finRows, metaMap);

    setStatus("ok", `Loaded S&P 500 financials (${state.all.length})`, "Merged Industry from constituents");
    populateFilters();
    apply();
    return;
  } catch (e) {
    // Try fallback.json
    try {
      const j = await fetchJSON(FALLBACK_JSON);
      state.all = j.rows || [];
      setStatus("warn", `Loaded fallback (${state.all.length})`, "Network blocked; using local data");
      populateFilters();
      apply();
      return;
    } catch {
      setStatus("bad", "Failed to load data", String(e?.message || e));
    }
  }
}

(async function init() {
  loadWatchlist();
  renderWatchlist();
  bindUI();
  await loadData();
})();