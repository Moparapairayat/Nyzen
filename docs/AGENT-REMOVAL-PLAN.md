# NyZen — Agent Feature Full Removal Plan

**Date:** 2026-09-16 · **Companion to:** `AUDIT-2026-09-16.md`, `ADMIN-PANEL-PLAN.md`
**Decision taken:** Agent feature removed **completely** — not just the app. This is Option **B** from
the main audit: agent app deleted **and Cash Out retired**, because Cash Out *is* the agent feature.
**Status:** Plan only — no code changed yet.

---

## 1. What "fully remove agent" actually means

The agent role is not a separate module. It exists in exactly one product flow: **Cash Out**.

```
User opens Cash Out
  -> types an agent mobile/username
  -> POST /agent/exist          verifies the agent
  -> POST /cash-out/store       debits user wallet, CREDITS the agent's wallet instantly
  -> user collects cash from that agent in person
```

Remove the agent and there is no counterparty left in that flow. So removing the agent feature fully
means **Cash Out goes with it**. Everything below follows from that.

### User impact — the one thing to confirm with the client

Cash Out is one of the user's withdrawal rails. After removal the remaining ways to take money out are:

| Rail | Status | Screens |
|---|---|---|
| **Bank Transfer** | Stays — fully built | `screens/user/bank-transfer/` (8 screens) |
| **MFS** (bKash/Nagad style) | Stays — fully built | `screens/user/mfs/` (5 screens) |
| ~~Cash Out (agent)~~ | **Removed** | — |

So users are not stranded — they lose the in-person cash pickup option, not the ability to withdraw.
**But this is a product decision, not a technical one.** If any real customer in Bangladesh depends on
physical cash pickup, that has to be answered before the code goes.

---

## 2. Removal inventory — verified file by file

### 2.1 Mobile app — delete outright

| Path | Size | Note |
|---|---|---|
| `apps/agent/` | 415 KB | Whole directory. Already dead — imports `AgentStack`, which does not exist. |
| `packages/mobile-shared/src/screens/user/cash-out/` | 7 files | All 6 Cash Out screens + `screennex.tsx` (the hallucinated garbage file from the audit — it lives here, so it goes free) |

### 2.2 Mobile app — edit

| File | Change |
|---|---|
| `src/screens/user/index.ts` | Remove 6 `CashOut*Screen` exports (lines 49–54) |
| `src/screens/user/dashboard/HomeScreen.tsx:84` | Remove the `{ label: 'Cash Out', icon: 'cash-outline', screen: 'CashOutScreen' }` tile |
| `src/screens/user/screen-configs.ts:240,250` | Remove `CashOutHistoryScreen` + `CashOutScreen` config blocks |
| `src/screens/user/transactions/TransactionHistoryScreen.tsx:85` | Remove `'CashOutTransactionDetailsScreen'` from the detail-route map |
| `src/services/ui/routes.ts:73,103-104,145-151` | Remove `checkAgent`, `walletCashOutRequest`, `walletCashOutHistory`, and the whole `cashOut` block |
| `src/services/ui/user.ts:1184-1300` | Remove `checkAgent`, `requestWalletCashOut`, `getWalletCashOutHistory`, `getCashOutCatalog`, `getCashOutPreview`, `createCashOut`, `getCashOutDetails` |
| `src/services/secureStore.ts:3` | `export type Role = 'user' \| 'agent' \| 'merchant'` → drop `'agent'` |
| `src/screens/shared/auth/LoginScreen.tsx:67,117,145`<br>`LoginSecurityPinScreen.tsx:73`<br>`OtpVerificationScreen.tsx:70` | 5 role casts `'user' \| 'agent' \| 'merchant'` → drop `'agent'` |
| `src/services/ui/client.ts:650,2005` | Mock handlers for the wallet cash-out paths (dies anyway with the mock-layer cleanup in audit M1) |

### 2.3 Backend — routes

**`routes/api.php` — remove 8 routes:**

```
119   POST /agent/exist                    UserProfileController::checkAgent
167   POST /wallet/cash-out/request        WalletFundingController::cashOutRequest     <- dead duplicate
168   GET  /wallet/cash-out/history        WalletFundingController::cashOutHistory     <- dead duplicate
227   GET  /cash-out/create                ServiceModuleController::cashOutCreate
228   GET  /cash-out/preview               ServiceModuleController::cashOutPreview
229   POST /cash-out/store                 ServiceModuleController::cashOutStore
230   GET  /cash-out/history               ServiceModuleController::cashOutHistory
231   GET  /cash-out/details/{id}          ServiceModuleController::cashOutDetails
```

> Two separate Cash Out implementations exist. `/wallet/cash-out/*` (`WalletFundingController`) is a
> generic non-agent version with a hardcoded `$fee = 2.0`, and **no screen calls it** — confirmed dead.
> `/cash-out/*` (`ServiceModuleController`) is the live agent one.

**`routes/web.php` — remove 24 admin agent routes** (lines 126–132, 146–155, 195–198, 208, 213):
agent deposits ×6, agent people-lists ×10, agent tickets ×4, agent transaction report, agent
notification report.

Also line 49 `admin.cashout.history` and line 118 `admin.cashout.charge.setting`.

> ⚠️ **Do not delete `admin.withdraw.data.*` (lines 174–177).** The menu labels them
> "Agent Withdrawals", but `BackofficeController::withdrawals($request, 'user', ...)` shows they are
> **user** withdrawals, mislabeled. Deleting them removes the only UI for user withdrawals. **Relabel
> the menu group to "User Withdrawals" instead.**

### 2.4 Backend — controllers

| File | Remove |
|---|---|
| `Api/ServiceModuleController.php` | 10 methods: `cashOutCreate` (512), `cashOutPreview` (574), `cashOutStore` (595), `cashOutHistory` (804), `cashOutDetails` (811), `cashOutPurposeCatalog` (1068), `cashOutProviderCatalog` (1083), `buildCashOutQuote` (1170), `resolveCashOutAgent` (1299), `maskCashOutValue` (1318) — roughly **820 lines** off a 6,556-line file |
| `Api/WalletFundingController.php` | `cashOutRequest` (925), `cashOutHistory` (988) |
| `Api/UserProfileController.php` | `checkAgent` (766) |
| `Admin/BackofficeController.php` | `agentDeposits` (491), `'agent' => 'Agents'` (117), `'agent' => 'Agent Transaction Report'` (212), the `agent_label`/`agent_placeholder`/`field_hint` validation + defaults (1307–1308, 1377–1379), the `NYZEN-AGENT-NETWORK` seed block (1401–1419) |
| `Admin/DashboardController.php` | `$agentCount` (20), `'agents' => $agentCount` (49), drop `'agent'` from the role whereIn (23) |
| `Admin/WalletOpsController.php` | `cashOutHistory` + the `agent_identifier`/`agent_name` search clauses (187–188, 209) |

### 2.5 Backend — services and commands

| File | Action |
|---|---|
| `Services/CashOutLifecycleService.php` | **Delete** (616 lines) |
| `Console/Commands/ProcessManualCashOutRequestsCommand.php` | **Delete** |
| `Console/Commands/SetManualCashOutStatusCommand.php` | **Delete** |
| `routes/console.php` | Remove `Schedule::command('cashout:process-manual ...')->everyFiveMinutes()` |
| `Services/TransactionContextService.php` | Remove the two `cash_out` serializer blocks (100–114, 420–437) |
| `Services/TransactionDomainSyncService.php` | Remove the `cash_out_requests` sync block (239–246) |
| `Services/WalletFlowService.php` | Remove 3 cash-out notification strings (499, 510, 527) |
| `Services/TransactionReportingService.php` | Remove `agent_name` / `agent_identifier` / `agent_identifier_hash` from the report columns (66–70) |
| `Services/DatabaseProductionReadinessService.php` | Remove the `cash_out_requests` PII entry (430) |
| `Console/Commands/BackfillOperationalPiiCommand.php` | Remove the `cash_out_requests.agent_identifier` backfill (22) |
| `Http/Middleware/EnforceModuleSettings.php` | Remove the `cash_out_enabled` guard (48–52) |
| `Models/AppModuleSetting.php` | Remove `cash_out_enabled` from `$fillable` and `casts()` (13, 28) |

### 2.6 Backend — admin views and menu

| File | Action |
|---|---|
| `resources/views/admin/operations/cashout.blade.php` | **Delete** (72 lines) |
| `resources/views/admin/partials/menu.json` | Remove **31 agent nodes** — 5 menu groups (Manage Agents, Agent Add Money, Agent Withdrawals, Agent Support Ticket, Agent reports). Keep `admin.module.setting` (it only matched on a keyword). Relabel "Agent Withdrawals" → "User Withdrawals" and keep its 4 routes. |
| `resources/views/admin/dashboard.blade.php` | Remove the agents stat card (2 refs) |
| `resources/views/admin/users/index.blade.php` | Remove `agent` from the role filter dropdown |
| `resources/views/admin/backoffice/withdraw_methods.blade.php` | Remove the 4 `agent_label` / `agent_placeholder` form fields |

> If the Filament rebuild in `ADMIN-PANEL-PLAN.md` is approved, **skip 2.6 entirely** — just do not
> port the agent module into the new panel. Do the removal in the API/services layer only.

### 2.7 Database — what to remove and what to KEEP

**Remove (config data, safe):**

- `database/migrations/2026_03_10_140000_refresh_cash_out_service_catalog_items.php`
- `database/migrations/2026_03_10_150000_refresh_cash_out_service_catalog_items_for_instant_agents.php`

  These only seed `service_catalog_items` rows for `module = 'cash_out'` / `code = 'nyzen-agent-network'`.
  Write **one new migration** that deletes those rows. Do not edit the old migrations — they have
  already run in production, and editing a run migration is how you desync environments.

**⛔ KEEP — do not drop, in any circumstance:**

| Object | Why |
|---|---|
| `cash_out_requests` table | Holds completed historical cash-outs. A wallet must retain transaction records; dropping this destroys them. |
| `cash_out_requests.agent_user_id` / `agent_name` / `agent_identifier` (+ `_encrypted` / `_hash` / `_last4`) | Referenced by existing rows. |
| `transactions` rows with `type = 'cash_out'` | These are ledger entries. They must stay readable in Transaction History and statements forever. |
| `users.role` values of `'agent'` | See section 3. |

Keep `App\Models\CashOutRequest` too — it becomes read-only history, still needed by
`TransactionHistory` and statement exports.

---

## 3. Open questions — I need answers before executing

### Q1 — Existing agent accounts and their wallet balances 🔴
`users` rows with `role = 'agent'` have real `wallets` rows with real balances (credited by past
cash-outs). Removing the feature does not remove the money. What should happen?

- **(a)** Convert them to `role = 'user'` — they keep their balance and use the app as normal customers. *Simplest, and my recommendation.*
- **(b)** Settle their balances out to bank, then deactivate.
- **(c)** Freeze the accounts and handle case-by-case.

I cannot query your production database from here, so **I do not know how many agent accounts exist or
what their total balance is**. Please run this and send me the result before I touch anything:

```sql
SELECT COUNT(*) AS agents FROM users WHERE LOWER(role) = 'agent';
SELECT COUNT(*) AS cashouts, COALESCE(SUM(source_total_debit), 0) AS total
  FROM cash_out_requests;
SELECT status, COUNT(*) FROM cash_out_requests GROUP BY status;
```

### Q2 — In-flight cash-outs 🔴
`cash_out_requests` rows with `status = 'pending'` mean **a user's wallet is already debited but the
cash was not collected yet**. If we delete the code while those exist, that money is stranded — no
screen, no endpoint, no scheduled command to complete or reverse it.

**These must be drained to a terminal state (completed or refunded) before the code is removed.**
The third query above tells us whether any exist. If yes, that is a pre-step, not part of the removal.

### Q3 — Client sign-off on losing cash pickup
Section 1. Bank Transfer and MFS remain, but in-person cash collection is gone. Does the client accept
this?

### Q4 — App release sequencing 🟠
If the backend endpoints are deleted before users update the app, **anyone still on the old build sees
Cash Out in the UI and gets a hard error on tap.** Options:

- **(a)** Ship the app update first, wait for adoption, then remove the backend. *Safest.*
- **(b)** Make `/cash-out/*` return a clean "This feature is no longer available" `410 Gone` for one
  release cycle, then delete.

I recommend **(b)** — it is honest to old clients and lets both sides ship at once.

> Note: you cannot use the existing module kill-switch for this. `EnforceModuleSettings:48` guards
> `api/v1/wallet/cash-out`, but the live endpoint is `api/v1/cash-out/*` — **the toggle has never
> actually protected the real route.** It is a pre-existing bug.

---

## 4. Execution order

| # | Step | Depends on |
|---|---|---|
| 0 | Run the Q1/Q2 queries; drain in-flight cash-outs | — |
| 1 | Delete `apps/agent/` | Nothing — it is already dead |
| 2 | Mobile: delete cash-out screens, strip routes/services/types (§2.1, §2.2) | Q3 |
| 3 | Ship the app release without Cash Out | Step 2 |
| 4 | Backend: `410 Gone` on `/cash-out/*` and `/agent/exist` | Q4(b) |
| 5 | Migrate agent accounts per Q1 | Q1 answer |
| 6 | Backend: delete routes, controllers, services, commands (§2.3–2.5) | Step 3 adoption |
| 7 | New migration deleting the `cash_out` catalog rows (§2.7) | Step 6 |
| 8 | Admin: menu + views, **relabel "Agent Withdrawals" → "User Withdrawals"** (§2.6) | — or skip if Filament |

Steps 1–2 are safe to do today. Step 6 onward should wait for the app release.

---

## 5. What this removes, in numbers

| | Count |
|---|---|
| Directories deleted | 2 (`apps/agent/`, `screens/user/cash-out/`) |
| Files deleted | ~13 |
| Backend LOC removed | ~1,550 (820 from `ServiceModuleController`, 616 `CashOutLifecycleService`, rest scattered) |
| Mobile LOC removed | ~2,400 (6 screens + services) |
| API routes removed | 8 |
| Admin routes removed | 26 |
| Menu nodes removed | 31 |
| Scheduled jobs removed | 1 |
| DB tables dropped | **0** — by design |

Bonus: `screennex.tsx` (audit finding M3, the invalid-syntax file that would break `tsc`) sits inside
`screens/user/cash-out/` and disappears with it.

---

## 6. Where this sits against the main audit

This removal is **Phase 3** in `AUDIT-2026-09-16.md`. It does not fix any of the critical security
findings, and it does not make them worse.

Two of them do touch this code, so removing it shrinks their blast radius slightly:

- **C3** (PIN bypass when no PIN is set) — `ServiceModuleController::assertPin` at `:610` is one of the
  11 vulnerable call sites. It goes away with `cashOutStore`. The other 10 remain and still need the
  real fix.
- **C4** (double-spend race) — `cashOutStore` is one caller of the unlocked
  `WalletFlowService::record()`. The service itself is still unsafe for every other flow.

**My recommendation stands: do Phase 0 (rotate the leaked secrets) and Phase 1 (C1–C4) first.** C1 —
the unauthenticated endpoint that lets anyone mint unlimited wallet balance — is live right now. Agent
removal is cleanup; that is a hole in a running money system.

But if you want the agent removal done first for client reasons, steps 1–2 are genuinely zero-risk and
I can start there.
