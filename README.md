# S&P 500 Screener (Static Website)

A professional, static stock screener UI inspired by Screener-style dashboards.

## What you get
- Fast table with search + filters (sector/industry + basic numeric filters)
- Click-to-sort columns
- Local watchlist (saved in your browser)
- Export filtered results to CSV
- GitHub Pages ready (no backend)

## Data
This project loads the **full S&P 500 constituents at runtime** from public CSV sources:

1. `datasets/s-and-p-500-companies` (raw GitHub CSV)
2. DataHub mirror
3. Local fallback sample (`data/fallback.json`) if the network blocks the CSV

The public S&P 500 constituent list is commonly published via Wikipedia and mirrored by these datasets. (See `index.html` footer link.)

## How to run locally
Just open `index.html` (or use a simple web server):

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`

## Deploy to GitHub Pages
1. Create a new repo on GitHub
2. Upload all files from this folder
3. In GitHub: **Settings → Pages → Deploy from branch**
4. Select `main` and `/ (root)` and save

## Notes
- Fundamental metrics (P/E, margins, etc.) are placeholders unless you enrich the dataset.
- If you want, you can replace the runtime CSV fetch with your own generated JSON file later.
