import fs from "fs/promises";

const CSV_URL =
    "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv";

function parseCSV(text) {
    // Handles commas + quotes + CRLF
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

        if (c === "\r") {
            if (text[i + 1] === "\n") i++;
            pushField(); pushRow(); i++; continue;
        }
        if (c === "\n") {
            pushField(); pushRow(); i++; continue;
        }

        field += c; i++;
    }

    if (field.length || row.length) {
        pushField(); pushRow();
    }

    while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
        rows.pop();
    }

    return rows;
}

function normalizeFromCSV(csvText) {
    const table = parseCSV(csvText.trim());
    const header = table[0].map(h => (h || "").trim());
    const idx = (name) => header.findIndex(h => h.toLowerCase() === name.toLowerCase());

    const iSymbol = idx("Symbol");
    const iName = idx("Name");
    const iSector = idx("Sector");
    const iIndustry = idx("Industry");

    const out = [];
    for (let r = 1; r < table.length; r++) {
        const row = table[r];
        const symbol = (row[iSymbol] || "").trim().toUpperCase();
        const name = (row[iName] || "").trim();
        if (!symbol || !name) continue;

        out.push({
            symbol,
            name,
            sector: (row[iSector] || "").trim(),
            industry: (row[iIndustry] || "").trim(),

            // Optional fundamentals placeholders (keep for your UI filters)
            marketCapB: null,
            pe: null,
            pb: null,
            roe: null,
            roce: null,
            debtToEq: null,
            opMargin: null,
            netMargin: null,
            salesG3Y: null,
            profitG3Y: null,

            updatedAt: null
        });
    }

    // Deduplicate by symbol
    const seen = new Set();
    return out.filter(x => (seen.has(x.symbol) ? false : (seen.add(x.symbol), true)));
}

async function main() {
    const res = await fetch(CSV_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error(`Failed to fetch CSV: HTTP ${res.status}`);
    const csv = await res.text();

    const rows = normalizeFromCSV(csv);

    const fallback = {
        rows,
        generatedAt: new Date().toISOString(),
        source: CSV_URL,
        note: "Generated full S&P 500 constituents fallback."
    };

    await fs.writeFile("fallback.json", JSON.stringify(fallback, null, 2), "utf-8");
    console.log(`Wrote fallback.json with ${rows.length} rows`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});