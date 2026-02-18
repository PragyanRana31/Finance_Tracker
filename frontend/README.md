# Spendly — Frontend

**Stack:** Plain HTML · CSS · Vanilla JavaScript (no build step required)  
**Connects to:** Backend API on `http://localhost:3001`

---

## Prerequisites

- A modern browser (Chrome 90+, Firefox 88+, Safari 14+, Edge 90+)
- The backend must be running before you open the frontend

---

## Quick start

### Step 1 — Start the backend first
```bash
cd ../backend
npm install
npm start
```
Verify it responds: open `http://localhost:3001/health` in your browser.  
You should see: `{"status":"ok","timestamp":"..."}`

### Step 2 — Serve the frontend

**Option A — VS Code Live Server (easiest)**
1. Install the [Live Server](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer) extension
2. Right-click `index.html` → **Open with Live Server**
3. It opens at `http://127.0.0.1:5500` (already in the backend's CORS allow-list)

**Option B — npx serve (recommended for terminal users)**
```bash
cd frontend
npx serve .
# Opens at http://localhost:3000
```

**Option C — Python (no install needed)**
```bash
cd frontend
python3 -m http.server 3000
# Open http://localhost:3000
```

**Option D — Node http-server**
```bash
npm install -g http-server
cd frontend
http-server -p 3000
# Open http://localhost:3000
```

> ⚠️ **Do NOT open `index.html` directly as a `file://` URL** if you have strict
> browser security settings — some browsers block `fetch()` from file origins.
> All the serve options above use `http://` which works correctly.

---

## Configuration

To change the backend URL (e.g. for a deployed backend), edit `config.js`:

```js
// config.js
window.SPENDLY_API_BASE = "https://your-api.example.com";
```

You do not need to touch `app.js`.

---

## Project structure

```
frontend/
├── index.html   ← Main page (all HTML structure)
├── style.css    ← All styles and responsive layout
├── app.js       ← API calls, rendering, form handling
├── config.js    ← Optional API URL override
└── README.md
```

---

## Features

| Feature | Detail |
|---------|--------|
| Add expense | Amount · Category (dropdown + custom) · Description · Date |
| Validation | Client-side + server-side errors shown inline per-field |
| Filter | By any category |
| Sort | Newest · Oldest · Highest · Lowest amount |
| Stats | Monthly total · Total entries · Category count |
| Connection check | Banner shown if backend is unreachable |
| Responsive | Mobile, tablet, and desktop layouts |

---

## Troubleshooting

**"Cannot connect to the backend" banner appears**  
→ Make sure the backend is running: `cd backend && npm start`

**CORS error in browser console**  
→ You are opening the frontend from an origin not in the backend's allow-list.  
→ Use one of the serve methods above (they use `http://localhost:3000` or `http://127.0.0.1:5500`, both allowed).  
→ Or add your origin to `CORS_ORIGIN` in the backend's `.env`.

**Categories dropdown is empty**  
→ The backend is unreachable or returned an error. Check the backend terminal for errors.

**Amount validation rejects my input**  
→ Amounts must be positive and have at most 2 decimal places (e.g. `250.50`, not `250.123`).
