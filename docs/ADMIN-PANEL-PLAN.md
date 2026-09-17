# NyZen Admin Panel — Rebuild Recommendation

**Date:** 2026-09-16 · **Companion to:** `AUDIT-2026-09-16.md`
**Status:** Recommendation only — no code changed yet.

---

## 1. What the current admin panel actually is

I measured it rather than guessing. The numbers reframe the whole question.

| Metric | Value |
|---|---|
| Admin routes defined | 181 |
| Menu entries (`menu.json`) | 158 — **all 158 resolve to a real route** |
| Blade views | 51 files, **3,921 lines total** |
| Admin controllers | 10 files, 2,740 lines (`BackofficeController` alone is 1,432) |
| Vendored theme assets | 11 MB in `public/assets/` |
| **Write actions (POST/PATCH/PUT/DELETE)** | **19 — and 2 of those are login/logout** |

### The decisive finding: it is a read-only report browser

Of 181 routes, **17 are real write operations**, and every one of them is *configuration* CRUD:
promotion offers, withdraw methods, service catalog, banners, API settings, module settings,
countries, admin role assignment.

**There is not one operational action in the entire panel.** Missing:

- KYC approve / reject — `Admin/KycController` is `index()` only: list + filter, nothing else
- User ban / unban / suspend — `Admin/UserController` is also `index()` only
- Wallet freeze, balance adjustment, manual credit/debit
- Transaction reversal / refund
- Cash-out or withdrawal approval
- Support ticket reply (tickets are listed but cannot be answered)
- Send notification to a user

So the panel presents a 158-item menu that *looks* like a full backoffice, but the operator can only
read tables and edit settings. For a live wallet, that is the gap that matters.

### Other structural problems

- **`menu.json`'s `permission` arrays are dead data.** Entries carry `"permission": ["view send money"]`
  etc., but nothing reads them. `EnsureAdmin` only checks `AdminAccess::canAccessRouteName()` against
  route-name wildcards in `config/admin_panel.php`. The permission strings are leftovers from the
  commercial script this was lifted from.
- **Permissions live in a config file, not the database.** Adding or changing an admin role requires a
  code change and a deploy. The "Roles" page is read-only — it just renders the config matrix.
- **Admins share the `users` table and guard with wallet customers.** An admin is a `users` row with
  `role = 'admin'`. That same row is reachable through the mobile API — so finding C2 in the main
  audit (email-only account takeover, no rate limiting) applies to admin accounts too.
- **No 2FA on admin login.** For a wallet backoffice this is a compliance failure, not a nice-to-have.
- **No rate limiting on admin login** (`routes/web.php` has zero `throttle`).
- **No audit log for admin actions.** A `FinancialOperationAudit` model and `FinancialAuditService`
  exist, but no `Admin/` controller writes to them.
- **Licensing question.** The `menu.json` shape (`keyword` search arrays + `permission` strings),
  Line Awesome icons, "Be Vietnam Pro" font and the `public/assets/global` + `public/assets/admin`
  layout match a commercial Laravel wallet script's theme. Worth confirming with the client that they
  hold a license that covers this use, before more work is invested in it.

---

## 2. The reframe

> "Rebuild the admin panel" is really **"build the operational backoffice that was never built."**

Only ~3,900 lines of Blade exist. There is very little to throw away — the cost is not in removing
the old panel, it is in writing the ~40 operational actions that do not exist yet, each of which
touches real money and therefore needs authorization, confirmation, validation and an audit trail.

Pick the approach that makes *those actions* cheap and safe to build. The read-only tables are the
easy part in any option.

---

## 3. Options

### Option 1 — Rebuild in Blade + Bootstrap (same as now, done properly)

- **Pros:** No new dependency. Full control of markup. Team already knows it.
- **Cons:** Every table, filter, sort, pagination, modal, confirmation, bulk action, form validation
  and CSV export is hand-written. That is where the months go. jQuery + select2 in 2026 is a
  maintenance liability. The safety rails a money backoffice needs (confirm-with-reason, maker-checker,
  audit-on-every-action) all have to be invented and then *consistently applied* by hand — and
  consistency by hand is exactly what failed the first time (five copies of `assertPin()` in the API).
- **Realistic effort:** 6–10 weeks.

### Option 2 — Filament v4 ✅ **Recommended**

A Laravel-native admin panel framework (TALL stack: Tailwind, Alpine, Livewire, Laravel).

- **Pros:**
  - Resources are generated from existing Eloquent models. Tables, search, filters, sorting,
    pagination, relation managers and exports come free — that covers the 164 read-only routes almost
    immediately.
  - **Actions are the killer feature here.** "Approve KYC", "Freeze wallet", "Reverse transaction",
    "Adjust balance" are each a class with a confirmation modal, a form (so you can require a reason),
    an authorization check, and a single place to write the audit record. This is precisely the
    missing 40 operations, and it is the part Option 1 makes expensive.
  - Laravel-native: reuses `WalletFlowService`, `FinancialAuditService`, existing Models and
    Policies directly. No API layer to build or secure.
  - Ships its own auth, and supports a **separate admin guard** — which lets us fix the
    "admins are wallet customers" problem properly.
  - Built-in 2FA support, DB-backed roles via `spatie/laravel-permission` (which replaces the config
    matrix), dark mode, responsive, accessible.
  - Runs on Laravel 12 / PHP 8.3 — the stack here is already `php ^8.2`, `laravel/framework ^12.0`. ✅
  - Removes the 11 MB vendored theme and the licensing question with it.
- **Cons:**
  - New dependency and a learning curve (~1 week to be productive).
  - Opinionated design — it will look like Filament. Heavy visual customisation fights the framework.
  - Livewire means server round-trips for interactivity; fine for a backoffice, wrong for a consumer app.
- **Realistic effort:** 2–3 weeks to exceed what exists today, ~4 weeks including the new operational
  actions.

### Option 3 — Separate React/Next SPA on the API

- **Pros:** Total design freedom. Could share components with a future web wallet.
- **Cons:** You must first build and secure a full admin REST API — and given the four critical auth
  holes in the existing API, adding a second privileged surface right now is the wrong direction.
  Two deployments, two auth systems, CORS, token handling. Everything Filament gives free is
  hand-built again.
- **Realistic effort:** 10–14 weeks.
- **Verdict:** wrong tool for an internal backoffice at this stage.

---

## 4. Recommendation

**Option 2 — Filament v4**, built as a *new* panel mounted at a separate path, running alongside the
old one, with the old panel deleted only once the new one covers it.

Why, in one line: the existing panel's entire value is ~17 config CRUDs plus a lot of tables —
Filament reproduces that in days, and then makes the ~40 missing money actions cheap *and* uniformly
safe, which is the actual job.

**Do not start this before Phase 1 of the main audit.** Building a privileged panel on top of an API
that lets anyone mint balance (C1) or take over any account by email (C2) just adds a second front
door to a house that is already open.

### Non-negotiables for a wallet backoffice

Whichever option is chosen, these are not optional — they are what separates a backoffice from a
liability:

1. **Separate `admins` table and guard.** Admins must not be rows in the customer `users` table, and
   must not be reachable through the mobile API.
2. **Mandatory 2FA** on every admin account.
3. **Audit log on every write** — actor, action, target, before/after values, reason, IP, timestamp.
   Immutable. `FinancialOperationAudit` already exists; wire it in from day one, not later.
4. **Maker-checker on money actions.** Balance adjustment and transaction reversal must be *requested*
   by one admin and *approved* by another. A single admin should never be able to move money alone.
5. **Rate limiting + IP allowlist** on admin login.
6. **DB-backed roles and permissions** (`spatie/laravel-permission`), not a config file.
7. **Per-action authorization via Policies**, not route-name wildcard matching.

---

## 5. Suggested sequence

| Step | Work | Est. |
|---|---|---|
| 0 | Main audit Phase 0 + Phase 1 (secrets, C1–C4) | — |
| 1 | Install Filament v4, separate `admins` table + guard, 2FA, `spatie/laravel-permission` | 3 days |
| 2 | Read-only Resources: Users, Transactions, KYC, Wallets, Tickets, all operations reports | 4 days |
| 3 | Config Resources — port the 17 existing writes: catalog, withdraw methods, banners, countries, module settings, offers | 3 days |
| 4 | **Operational Actions** (new): KYC approve/reject, user ban, wallet freeze, balance adjust, transaction reversal, ticket reply, send notification — each with confirmation + reason + audit | 5 days |
| 5 | Maker-checker approval queue for money actions | 3 days |
| 6 | Dashboard widgets, exports, delete old panel + 11 MB theme, drop dead `menu.json` | 2 days |

Roughly **4 weeks**, and at the end of step 2 it already does more than the current panel.

---

## 6. Decisions I need

1. **Filament, or do you want to stay on hand-written Blade?** (My recommendation is Filament; I will
   follow your call either way.)
2. **Is maker-checker acceptable to the client?** It is slower to operate but it is the standard
   control for wallet backoffices. If the client refuses, that needs to be their documented decision.
3. **Does the client hold a license for the current admin theme?** Affects whether we can keep any of
   `public/assets/` — and whether the existing panel was ever safe to ship.
4. **Agent menu entries** — section 3 of the main audit. If you choose Option B there (retire Cash
   Out), the new panel should be built without the agent module rather than porting and then removing it.
