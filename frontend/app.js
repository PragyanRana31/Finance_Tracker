/**
 * Spendly — Expense Tracker Frontend
 * Connects to the Spendly API on localhost:3001
 *
 * To point at a different backend, change API_BASE below.
 */

// ─── Config ───────────────────────────────────────────────────────────────────
// Override by setting window.SPENDLY_API_BASE in config.js
const API_BASE = window.SPENDLY_API_BASE || "http://localhost:3001";

// ─── DOM helpers ─────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const fAmount         = $("f-amount");
const fCategorySelect = $("f-category");
const fCategoryCustom = $("f-category-custom");
const fDescription    = $("f-description");
const fDate           = $("f-date");
const expenseForm     = $("expense-form");
const btnAdd          = $("btn-add");
const formAlert       = $("form-alert");

const filterCategory  = $("filter-category");
const sortOrder       = $("sort-order");
const expContainer    = $("expenses-container");
const connectionError = $("connection-error");

// ─── App state ────────────────────────────────────────────────────────────────
let allExpenses   = [];
let allCategories = [];

// ─── Formatters ───────────────────────────────────────────────────────────────
const formatINR = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(parseFloat(n));

function formatDate(dateStr) {
  if (!dateStr) return "—";
  // Parse as local date (avoid UTC offset shifting the day)
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function relativeDay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today  = new Date(); today.setHours(0, 0, 0, 0);
  const diff   = Math.round((today - target) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7)  return `${diff}d ago`;
  return "";
}

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ─── API layer ────────────────────────────────────────────────────────────────
const api = {
  async _fetch(path, options = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { "Content-Type": "application/json", ...options.headers },
      ...options,
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body: json };
  },

  getExpenses({ category = "", sort = "date_desc" } = {}) {
    const params = new URLSearchParams({ sort });
    if (category) params.set("category", category);
    return this._fetch(`/expenses?${params}`);
  },

  getCategories() {
    return this._fetch("/expenses/categories");
  },

  createExpense(payload) {
    return this._fetch("/expenses", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  // Default date = today
  fDate.valueAsDate = new Date();

  // Load categories first, then expenses
  const categoriesOk = await loadCategories();
  if (categoriesOk) {
    await loadExpenses();
  }

  // Form submit
  expenseForm.addEventListener("submit", handleAddExpense);

  // Filters & sorting
  filterCategory.addEventListener("change", loadExpenses);
  sortOrder.addEventListener("change", loadExpenses);
});

// ─── Load categories ──────────────────────────────────────────────────────────
async function loadCategories() {
  let result;
  try {
    result = await api.getCategories();
  } catch {
    showConnectionError();
    return false;
  }

  hideConnectionError();

  if (!result.ok || !Array.isArray(result.body.data)) {
    console.error("Unexpected categories response:", result.body);
    return false;
  }

  allCategories = result.body.data;

  // Populate form dropdown
  fCategorySelect.innerHTML = '<option value="">— Select a category —</option>';
  allCategories.forEach((cat) => {
    fCategorySelect.insertAdjacentHTML(
      "beforeend",
      `<option value="${escHtml(cat)}">${escHtml(cat)}</option>`
    );
  });

  // Populate filter dropdown (preserve current selection)
  const prevFilter = filterCategory.value;
  filterCategory.innerHTML = '<option value="">All categories</option>';
  allCategories.forEach((cat) => {
    const selected = cat === prevFilter ? " selected" : "";
    filterCategory.insertAdjacentHTML(
      "beforeend",
      `<option value="${escHtml(cat)}"${selected}>${escHtml(cat)}</option>`
    );
  });

  $("stat-cats").textContent = allCategories.length;
  return true;
}

// ─── Load & render expenses ───────────────────────────────────────────────────
async function loadExpenses() {
  showListLoading();

  let result;
  try {
    result = await api.getExpenses({
      category: filterCategory.value,
      sort: sortOrder.value,
    });
  } catch {
    showConnectionError();
    expContainer.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">⚠</span>
        <p>Could not reach the backend. Is the server running?</p>
      </div>`;
    return;
  }

  hideConnectionError();

  if (!result.ok || !Array.isArray(result.body.data)) {
    expContainer.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">⚠</span>
        <p>Unexpected response from the server.</p>
      </div>`;
    return;
  }

  allExpenses = result.body.data;
  renderExpenses(allExpenses);
  updateStats(allExpenses);
}

function renderExpenses(expenses) {
  if (expenses.length === 0) {
    const msg = filterCategory.value
      ? `No expenses in <em>${escHtml(filterCategory.value)}</em> yet.`
      : "No expenses yet. Add your first one!";
    expContainer.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">◎</span>
        <p>${msg}</p>
      </div>`;
    return;
  }

  const rows = expenses
    .map(
      (e) => `
    <tr>
      <td>
        <span class="td-date-primary">${formatDate(e.date)}</span>
        ${relativeDay(e.date) ? `<span class="td-date-rel">${relativeDay(e.date)}</span>` : ""}
      </td>
      <td><span class="cat-pill">${escHtml(e.category)}</span></td>
      <td class="td-desc" title="${escHtml(e.description)}">${
        e.description
          ? escHtml(e.description)
          : '<span class="muted">—</span>'
      }</td>
      <td class="td-amount">${formatINR(e.amount)}</td>
    </tr>`
    )
    .join("");

  expContainer.innerHTML = `
    <div class="table-scroll">
      <table class="expenses-table">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Category</th>
            <th scope="col">Description</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

// ─── Stats ────────────────────────────────────────────────────────────────────
function updateStats(expenses) {
  const total = expenses.reduce((s, e) => s + parseFloat(e.amount), 0);
  $("total-badge").textContent = `Total: ${formatINR(total)}`;

  const thisMonth = new Date().toISOString().slice(0, 7); // "YYYY-MM"
  const monthTotal = expenses
    .filter((e) => e.date && e.date.startsWith(thisMonth))
    .reduce((s, e) => s + parseFloat(e.amount), 0);

  $("stat-month").textContent = formatINR(monthTotal);
  $("stat-count").textContent = expenses.length;
  // stat-cats is updated in loadCategories — reflects actual category count
}

// ─── Add expense ──────────────────────────────────────────────────────────────
async function handleAddExpense(evt) {
  evt.preventDefault();
  clearFieldErrors();
  hideFormAlert();

  // The custom text field takes priority over the dropdown if filled
  const category = fCategoryCustom.value.trim() || fCategorySelect.value;

  const payload = {
    amount:      fAmount.value.trim(),
    category:    category,
    description: fDescription.value.trim(),
    date:        fDate.value,
  };

  // Client-side pre-validation (mirrors server rules; fast feedback)
  const clientErrors = validateClient(payload);
  if (clientErrors.length > 0) {
    clientErrors.forEach(({ field, message }) => showFieldError(field, message));
    showFormAlert("Please fix the errors below.", "error");
    return;
  }

  setSubmitLoading(true);

  let result;
  try {
    result = await api.createExpense(payload);
  } catch {
    showFormAlert("Cannot reach the server. Is the backend running?", "error");
    setSubmitLoading(false);
    return;
  }

  setSubmitLoading(false);

  if (result.ok) {
    showFormAlert("Expense added successfully! ✓", "success");
    resetForm();
    // Reload both so new custom categories appear in the dropdown
    await loadCategories();
    await loadExpenses();
  } else if (result.status === 422 && Array.isArray(result.body.errors)) {
    // Show each field-level error inline
    result.body.errors.forEach(({ field, message }) => showFieldError(field, message));
    showFormAlert("Please fix the errors below.", "error");
  } else {
    const fallback =
      result.body?.errors?.[0]?.message ?? "An unexpected error occurred.";
    showFormAlert(fallback, "error");
  }
}

// ─── Client-side validation (fast feedback, mirrors server rules) ─────────────
function validateClient({ amount, category, date }) {
  const errors = [];

  if (!amount) {
    errors.push({ field: "amount", message: "Amount is required." });
  } else if (isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
    errors.push({ field: "amount", message: "Amount must be a positive number." });
  } else if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
    errors.push({ field: "amount", message: "At most two decimal places allowed." });
  }

  if (!category) {
    errors.push({ field: "category", message: "Category is required." });
  }

  if (!date) {
    errors.push({ field: "date", message: "Date is required." });
  }

  return errors;
}

// ─── UI helpers ───────────────────────────────────────────────────────────────
function showFieldError(field, message) {
  const el = $(`err-${field}`);
  if (el) el.textContent = message;
}

function clearFieldErrors() {
  ["amount", "category", "date"].forEach((f) => {
    const el = $(`err-${f}`);
    if (el) el.textContent = "";
  });
}

function showFormAlert(message, type /* "success" | "error" */) {
  formAlert.textContent = message;
  formAlert.className = `form-alert ${type}`;
  // Auto-dismiss successes after 4 s
  if (type === "success") {
    setTimeout(hideFormAlert, 4000);
  }
}

function hideFormAlert() {
  formAlert.textContent = "";
  formAlert.className = "form-alert hidden";
}

function showConnectionError() {
  connectionError.classList.remove("hidden");
}

function hideConnectionError() {
  connectionError.classList.add("hidden");
}

function showListLoading() {
  expContainer.innerHTML = `
    <div class="loading-state">
      <div class="spinner" aria-hidden="true"></div>
      <span>Loading expenses…</span>
    </div>`;
}

function setSubmitLoading(on) {
  btnAdd.disabled = on;
  $("btn-text").textContent = on ? "Adding…" : "Add Expense";
  $("btn-spinner").classList.toggle("hidden", !on);
}

function resetForm() {
  fAmount.value         = "";
  fCategorySelect.value = "";
  fCategoryCustom.value = "";
  fDescription.value    = "";
  fDate.valueAsDate     = new Date();
  clearFieldErrors();
}
