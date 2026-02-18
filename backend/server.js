/**
 * Spendly — Expense Tracker API
 * Stack: Express + better-sqlite3 (SQLite)
 * Port:  process.env.PORT (default 3001)
 */

import express from "express";
import cors from "cors";
import Database from "better-sqlite3";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─── App setup ────────────────────────────────────────────────────────────────
const app = express();
const PORT = process.env.PORT || 3001;

// Parse allowed origins from env, fallback to localhost dev origins
const ALLOWED_ORIGINS = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim())
  : [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:5500",
      "http://127.0.0.1:5500",
      "null", // file:// origins appear as "null" in the browser
    ];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (curl, Postman, mobile apps)
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      callback(new Error(`CORS: origin '${origin}' not allowed`));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Idempotency-Key"],
  })
);

app.use(express.json());

// ─── Database ─────────────────────────────────────────────────────────────────
const DB_PATH = process.env.DB_PATH || path.join(__dirname, "expenses.db");
const db = new Database(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS expenses (
    id              TEXT    PRIMARY KEY,
    idempotency_key TEXT    UNIQUE,
    amount_paise    INTEGER NOT NULL CHECK(amount_paise > 0),
    category        TEXT    NOT NULL,
    description     TEXT    NOT NULL DEFAULT '',
    date            TEXT    NOT NULL,
    created_at      TEXT    NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_cat  ON expenses(category);
  CREATE INDEX IF NOT EXISTS idx_date ON expenses(date DESC);
  CREATE INDEX IF NOT EXISTS idx_idem ON expenses(idempotency_key);
`);

// ─── Helpers ──────────────────────────────────────────────────────────────────
const DEFAULT_CATEGORIES = [
  "Education",
  "Entertainment",
  "Food",
  "Health",
  "Housing",
  "Other",
  "Shopping",
  "Transport",
  "Travel",
  "Utilities",
];

/** Convert rupees (string/number) to integer paise */
const toPaise = (n) => Math.round(parseFloat(n) * 100);

/** Serialize a DB row to the public API shape */
const serialize = (row) => ({
  id:           row.id,
  amount:       (row.amount_paise / 100).toFixed(2), // "1234.50"
  amount_paise: row.amount_paise,
  category:     row.category,
  description:  row.description,
  date:         row.date,
  created_at:   row.created_at,
});

// ─── Validation ───────────────────────────────────────────────────────────────
function validateExpense(body) {
  const errors = [];
  const { amount, category, date } = body ?? {};

  // Amount
  if (amount === undefined || amount === null || String(amount).trim() === "") {
    errors.push({ field: "amount", message: "Amount is required." });
  } else {
    const num = parseFloat(amount);
    if (isNaN(num)) {
      errors.push({ field: "amount", message: "Amount must be a number." });
    } else if (num <= 0) {
      errors.push({ field: "amount", message: "Amount must be greater than zero." });
    } else if (!/^\d+(\.\d{1,2})?$/.test(String(amount).trim())) {
      errors.push({ field: "amount", message: "Amount must have at most two decimal places." });
    }
  }

  // Category
  if (!category || !String(category).trim()) {
    errors.push({ field: "category", message: "Category is required." });
  }

  // Date
  if (!date) {
    errors.push({ field: "date", message: "Date is required." });
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.push({ field: "date", message: "Date must be in YYYY-MM-DD format." });
  } else {
    const parsed = new Date(date + "T00:00:00");
    if (isNaN(parsed.getTime())) {
      errors.push({ field: "date", message: "Date is not a valid calendar date." });
    }
  }

  return errors;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

/**
 * GET /health
 * Liveness check.
 */
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

/**
 * GET /expenses/categories
 * Returns merged default + user-created categories, sorted alphabetically.
 * IMPORTANT: registered before /expenses so Express does not confuse
 * "categories" for a dynamic :id segment.
 */
app.get("/expenses/categories", (_req, res) => {
  try {
    const dbCategories = db
      .prepare("SELECT DISTINCT category FROM expenses ORDER BY category")
      .all()
      .map((r) => r.category);

    const merged = [...new Set([...DEFAULT_CATEGORIES, ...dbCategories])].sort();
    return res.json({ data: merged });
  } catch (err) {
    console.error("[GET /expenses/categories]", err.message);
    return res.status(500).json({ errors: [{ message: "Failed to retrieve categories." }] });
  }
});

/**
 * GET /expenses?category=Food&sort=date_desc
 * Supported sort values: date_desc | date_asc | amount_desc | amount_asc
 */
app.get("/expenses", (req, res) => {
  try {
    const { category = "", sort = "date_desc" } = req.query;

    let query = "SELECT * FROM expenses WHERE 1=1";
    const params = [];

    if (category && category.trim() && category !== "all") {
      query += " AND category = ?";
      params.push(category.trim());
    }

    const sortMap = {
      date_desc:   "date DESC, created_at DESC",
      date_asc:    "date ASC,  created_at ASC",
      amount_desc: "amount_paise DESC, date DESC",
      amount_asc:  "amount_paise ASC,  date DESC",
    };
    query += ` ORDER BY ${sortMap[sort] ?? sortMap.date_desc}`;

    const results = db.prepare(query).all(...params).map(serialize);
    return res.json({ data: results });
  } catch (err) {
    console.error("[GET /expenses]", err.message);
    return res.status(500).json({ errors: [{ message: "Failed to retrieve expenses." }] });
  }
});

/**
 * POST /expenses
 * Creates a new expense. Supports idempotency via `Idempotency-Key` header.
 */
app.post("/expenses", (req, res) => {
  try {
    const idempotencyKey = req.headers["idempotency-key"] || null;

    // Idempotency: if already processed, return the original record
    if (idempotencyKey) {
      const existing = db
        .prepare("SELECT * FROM expenses WHERE idempotency_key = ?")
        .get(idempotencyKey);
      if (existing) {
        return res.status(201).json({ data: serialize(existing), idempotent: true });
      }
    }

    // Validate
    const errors = validateExpense(req.body);
    if (errors.length > 0) {
      return res.status(422).json({ errors });
    }

    const { amount, category, description = "", date } = req.body;

    const id         = uuidv4();
    const created_at = new Date().toISOString();

    db.prepare(
      `INSERT INTO expenses
         (id, idempotency_key, amount_paise, category, description, date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      idempotencyKey ?? null,
      toPaise(amount),
      category.trim(),
      description.trim(),
      date,
      created_at
    );

    const newRecord = db.prepare("SELECT * FROM expenses WHERE id = ?").get(id);
    return res.status(201).json({ data: serialize(newRecord) });
  } catch (err) {
    console.error("[POST /expenses]", err.message);
    return res.status(500).json({ errors: [{ message: "Failed to create expense." }] });
  }
});

// ─── 404 ──────────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ errors: [{ message: "Not found." }] });
});

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error("[unhandled error]", err.message);
  res.status(500).json({ errors: [{ message: "Internal server error." }] });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n✓  Spendly API running`);
  console.log(`   URL      →  http://localhost:${PORT}`);
  console.log(`   Database →  ${DB_PATH}`);
  console.log(`   CORS     →  ${ALLOWED_ORIGINS.join(", ")}\n`);
});

export default app;
