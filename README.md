# zaso P&L Tracker

This is the static website source. No build step or package installation is required.

1. Extract the ZIP.
2. In the extracted folder, run `py -m http.server 8000` on Windows, or `python3 -m http.server 8000` on macOS/Linux.
3. Open http://localhost:8000/.

Open Settings → Trades to import closed-trade CSV files. Trade history and theme settings are stored in the browser for the site address you use. Import a CSV backup to bring your trades from the hosted site to your local copy.

- index.html is the page shell.
- style.css, customize.css, and polish.css define the layout and themes.
- app.js handles navigation and the dashboard.
- trades.js handles CSV imports and local storage.
- performance.js handles trade history, charts, and calendar data.
- customize.js handles theme and background settings.
