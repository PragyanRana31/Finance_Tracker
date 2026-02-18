# Spendly — Backend API

**Stack:** Node.js · Express · better-sqlite3 (SQLite)  
**Port:** `3001` (default)

---

## Prerequisites

| Tool | Minimum version |
|------|----------------|
| Node.js | 18.x or higher |
| npm | 8.x or higher |

Check your versions:
```bash
node -v   # should print v18.x.x or higher
npm -v
```

---

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Create a .env file
cp .env.example .env
# Edit .env if you need to change PORT or CORS_ORIGIN

# 3. Start the server
npm start
```

The server prints:
```
✓  Spendly API running
   URL      →  http://localhost:3001
   Database →  /path/to/expenses.db
   CORS     →  http://localhost:3000, ...
```

### Development mode (auto-restart on save)
```bash
npm run dev
```

---

## Environment variables

Copy `.env.example` to `.env` and edit as needed.  
All variables are optional — sensible defaults are built in.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3001` | Port the API listens on |
| `CORS_ORIGIN` | *(see server.js)* | Comma-separated allowed frontend origins |
| `DB_PATH` | `./expenses.db` | Path to the SQLite database file |

Example `.env`:
```env
PORT=3001
CORS_ORIGIN=http://localhost:3000,http://127.0.0.1:3000
```

---

## API Reference

### `GET /health`
Liveness check.

**Response:**
```json
{ "status": "ok", "timestamp": "2025-01-01T12:00:00.000Z" }
```

---

### `GET /expenses`
Returns all expenses, optionally filtered and sorted.

**Query parameters:**

| Param | Values | Default |
|-------|--------|---------|
| `category` | Any category string | *(all)* |
| `sort` | `date_desc` · `date_asc` · `amount_desc` · `amount_asc` | `date_desc` |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "amount": "250.50",
      "amount_paise": 25050,
      "category": "Food",
      "description": "Lunch",
      "date": "2025-06-15",
      "created_at": "2025-06-15T10:30:00.000Z"
    }
  ]
}
```

---

### `GET /expenses/categories`
Returns merged list of default + user-created categories.

**Response `200`:**
```json
{ "data": ["Education", "Entertainment", "Food", "Health", ...] }
```

---

### `POST /expenses`
Creates a new expense.

**Request body:**
```json
{
  "amount":      "250.50",
  "category":    "Food",
  "description": "Lunch at canteen",
  "date":        "2025-06-15"
}
```

**Optional header:** `Idempotency-Key: <unique-string>`  
Retrying with the same key returns the original record without creating a duplicate.

**Response `201`:**
```json
{ "data": { ...expense object... } }
```

**Response `422` (validation error):**
```json
{
  "errors": [
    { "field": "amount",   "message": "Amount is required." },
    { "field": "category", "message": "Category is required." }
  ]
}
```

---

## Database

The SQLite database file (`expenses.db`) is created automatically on first run in the backend folder. You do not need to create it manually.

To reset all data:
```bash
rm expenses.db
npm start   # a fresh database is created
```

---

## Project structure

```
backend/
├── server.js        ← Single entry point (all routes + DB logic)
├── package.json
├── .env.example     ← Copy to .env and edit
├── expenses.db      ← Auto-created SQLite database (gitignore this)
└── README.md
```

---

## Troubleshooting

**`Error: Cannot find module 'better-sqlite3'`**  
→ Run `npm install` in the backend folder.

**`EADDRINUSE: address already in use :::3001`**  
→ Another process is using port 3001. Either kill it or set `PORT=3002` in `.env`.

**Frontend gets CORS errors**  
→ Make sure the frontend origin is in `ALLOWED_ORIGINS` inside `server.js`, or set `CORS_ORIGIN` in your `.env`.
