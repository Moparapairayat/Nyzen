# NyZen — Master Plan v2 (Global Multi-Currency Neobank, Pre-Launch)

**Date:** 2026-09-16 · **Replaces:** Master Plan v1
**Companions (findings still valid):** `AUDIT-2026-09-16.md`, `ADMIN-PANEL-PLAN.md`, `AGENT-REMOVAL-PLAN.md`

**Product target:** Global multi-currency, multi-wallet digital banking — virtual cards via third-party
providers (Strowallet), crypto (Circle/Binance), **merchant side stays and gets built**, **agent removed**.
**Status:** Never launched. No production users. Plan only — no code changed yet.

---

## 0. Read this first — three findings that change the product, not just the code

### 🔴 F1 — There is no multi-currency wallet. It is a display illusion.

This is the most important thing in this document.

A migration on 2026-03-06, `enforce_single_wallet_per_user.php`, **deliberately destroyed** the
multi-wallet schema. It dropped `unique(user_id, currency)`, added `unique(user_id)`, and merged every
existing currency balance into one row using **hardcoded FX rates written into the migration file**
(`'BDT' => 121.0`, `'EUR' => 0.92`, `'GBP' => 0.79`).

So today: **one wallet row, one balance, one currency.**

Then `WalletFlowService::summarizeWallets()` takes that single balance and converts it into every
supported currency, returning each as a separate "wallet" object with its own `available_balance`.

A user holding $100 is shown:

| "Wallet" | Balance shown |
|---|---|
| USD | $100 |
| EUR | €92 |
| GBP | £79 |
| BDT | ৳12,100 |

That is **the same $100, rendered four times**. The user cannot hold EUR and USD at the same time.
They cannot be paid in EUR and keep it in EUR. Every spend converts through `convertWalletDelta()`
with float arithmetic. There is no per-currency ledger, no FX spread, no revenue on conversion.

**For a global multi-currency bank this is the whole product, and it does not exist.** Everything in
Phase 1 below follows from fixing this.

Also: only **4 currencies** exist (USD, EUR, GBP, BDT), hardcoded in a PHP `const` array in
`WalletCurrencyService`. Adding a currency is a code deploy.

### 🔴 F2 — The app fabricates bank account details and charges a fee for them

`BankingController::generateBankAccountIdentity()` (line 886) generates a user's "bank account" like this:

```php
$numericSeed = preg_replace('/\D/', '', hash('sha256', $userId.'|'.$currency.'|'.$accountId));

'GBP' => [
    'account_number' => 'GB-' . substr($numericSeed, 0, 10),
    'iban'           => 'GB33RBKU' . substr($numericSeed, 0, 14),
    'swift_code'     => 'RBKUGB2L',
],
```

The bank behind it is hardcoded in `WalletCurrencyService`: *"Community Bank, 225 Liberty Street, New
York"* (SWIFT `CMNBUS33`), *"Royal Bank, 250 Bishopsgate, London"* (`RBKUGB2L`), *"Dhaka Bank, 14
Gulshan Avenue"* (`DHAKBDDH`).

None of it is real. The IBANs do not even carry valid checksums. And the flow **debits a real setup
fee** from the user's wallet before handing these details over
(`BankingController:535` → `walletFlow->record(... 'bank_account_setup_fee', 'debit' ...)`).

A user will give those details to an employer to receive a salary. **That money goes nowhere**, and
they paid for the privilege.

**This must be removed or replaced with a real BaaS partner before launch.** Not a refactor item — a
product/legal one. Either integrate a real virtual-account provider, or delete the feature.

### 🟠 F3 — The merchant product does not exist on the backend

Merchant stays, per your decision. But what exists today is:

- `POST /merchant/exist` — a lookup endpoint. That is the entire merchant API.
- Admin listing routes that reuse the generic `people()` method.
- `apps/merchant/` — a 35-line shell importing `MerchantStack`, **which does not exist** (same dead
  state the agent app was in).

There is **no** merchant onboarding, payment acceptance, MDR/fee engine, settlement, payout, refund,
terminal/QR-for-merchant, or merchant reporting.

**"Merchant stays" means building it from zero.** That is a real product workstream, scoped in Phase 5.

---

## 1. Target architecture

The current design is "controller talks to wallet row." For a global multi-currency bank with card and
crypto providers plus a merchant side, that will not hold. Target:

```
┌──────────────────────────────────────────────────────────────┐
│  Clients:  User app  ·  Merchant app  ·  Admin (Filament)    │
└───────────────────────────┬──────────────────────────────────┘
                            │  versioned REST API
┌───────────────────────────┴──────────────────────────────────┐
│  Domain services                                             │
│  Accounts · Payments · FX · Cards · Crypto · Merchant ·      │
│  Compliance · Notifications                                  │
└───────────────────────────┬──────────────────────────────────┘
┌───────────────────────────┴──────────────────────────────────┐
│  ⭐ DOUBLE-ENTRY LEDGER  (single source of truth for money)   │
│  accounts · journal_entries · postings · balances            │
│  per user, per currency · integer minor units · immutable    │
└───────────────────────────┬──────────────────────────────────┘
┌───────────────────────────┴──────────────────────────────────┐
│  Provider abstraction  (interface per capability)            │
│  CardProvider     → Strowallet | future                      │
│  CryptoProvider   → Circle | Binance                         │
│  KycProvider      → Didit | future                           │
│  PayoutProvider   → bank | MFS | future                      │
│  FxRateProvider   → CurrencyAPI | future                     │
└──────────────────────────────────────────────────────────────┘
```

### The four pillars

**P1 — Double-entry ledger.** Every money movement becomes balanced postings (debits = credits). A
balance is *derived*, never stored-and-mutated. This structurally eliminates C4 (the double-spend
race), makes reconciliation possible, and is the only sane way to do multi-currency and merchant
settlement. It is also what every auditor and regulator will ask for.

**P2 — Integer minor units.** Money as `bigint` minor units with an explicit currency exponent — not
`float`, not `decimal` + `(float)` casts. **Multi-currency forces this**: JPY has 0 decimals, BHD/KWD
have 3, USD/EUR have 2. A fixed `decimal(18,2)` cannot represent a global currency set correctly.
This closes the v1 "option (b)" — for a global product there is only one right answer.

**P3 — Provider abstraction.** `CardProviderInterface`, `CryptoProviderInterface`,
`KycProviderInterface`, `PayoutProviderInterface`. Today Strowallet is wired directly into
`VirtualCardController` (1,885 lines). With an interface you can add a second card issuer per region,
run sandbox/live side by side, and test without hitting a provider.

**P4 — Compliance as a first-class module.** Global means multiple jurisdictions: KYC tiers with
per-tier limits, sanctions/PEP screening, transaction monitoring, travel rule for crypto, immutable
audit. Bolting this on later means rebuilding the money layer around it.

---

## 2. The plan

### Phase 0 — Secrets · 0.5 day · **DO FIRST**

Unchanged from v1, and still the only item whose risk is live *right now* regardless of launch status:
`CIRCLE_ENVIRONMENT=live`, `DIDIT_ENVIRONMENT=live`, and real Binance keys sit in
`apps/backend/.env`, while `apps/user/.env` is **tracked in a GitHub repo**. Those provider accounts
can be drained without your app having a single user.

| # | Task |
|---|---|
| 0.1 | Rotate every key: Binance, Circle (`CIRCLE_API_KEY` + `CIRCLE_ENTITY_SECRET_HEX`), Strowallet, Dodo + webhook secret, Didit + webhook secret, Resend, OneSignal, CurrencyAPI |
| 0.2 | `git rm --cached .env` in `apps/user`; add `.env` to its `.gitignore` |
| 0.3 | Purge from history (`git filter-repo`), force-push |
| 0.4 | Delete `temp_deploy_key`; rotate that key pair |
| 0.5 | `APP_DEBUG=false`, `APP_ENV=production`, `LOG_LEVEL=warning` on deployed envs |
| 0.6 | Confirm whether the GitHub repo is/was public — if yes, assume every key was harvested |

---

### Phase 1 — Scope reset · 1 week

Cut everything that is not part of the target product, **before** building on top of it.

| # | Task |
|---|---|
| 1.1 | **Agent removal** — execute `AGENT-REMOVAL-PLAN.md`, simplified by pre-launch: delete `apps/agent/`, the 6 cash-out screens, 8 API routes, 10 `ServiceModuleController` methods (~820 lines), `CashOutLifecycleService` (616 lines), 2 commands, 1 scheduled job, 24 admin routes, 31 menu nodes. **Drop `cash_out_requests` outright** — no history to keep. Remember: the menu group labelled "Agent Withdrawals" actually points at *user* withdrawal routes — relabel, do not delete. |
| 1.2 | **Decide on the fake bank accounts (F2)** — remove the feature, or commit to a real BaaS partner. Do not carry fabricated IBANs into the new ledger. |
| 1.3 | **Repo junk** — `.tmp_missing.php`, `.tmp_routes.json` (178 KB), `tmp_send_money_smoke.php`, `.phpunit.result.cache`, `run-android.log`, `.codex/`, `dist/` (15 MB), empty `types/`, `device-screen.png`, `dodopayments-*.tgz` (2 MB) |
| 1.4 | **Real npm workspaces** — today no `workspaces` key, 3 drifted lockfiles (`expo ~55.0.0` vs `~55.0.4`, unused `axios`) |
| 1.5 | **Strip the dead mock API** — ~2,000 of `client.ts`'s 2,698 lines are unreachable behind `const useBackendApi = true` |
| 1.6 | Delete the 20 two-line re-export shims, `ScreenScaffold.tsx`, `services/payments.ts`, `types/navigation.ts` |
| 1.7 | **Squash the 66 migrations** into a clean baseline (29 are `add_`/`refresh_` patches from ~5 weeks of churn). Only possible pre-launch. |

`screennex.tsx` — the invalid-syntax file that breaks `tsc` — lives in the cash-out directory and dies with 1.1.

---

### Phase 2 — ⭐ The ledger · 3 weeks · **the foundation everything else sits on**

| # | Task |
|---|---|
| 2.1 | Schema: `ledger_accounts` (per user × currency, plus system accounts: fees, FX, settlement, provider float, suspense), `journal_entries`, `postings`. Money as `bigint` minor units + currency exponent. |
| 2.2 | **Real multi-currency wallets** — restore `unique(user_id, currency)`. Reverse `enforce_single_wallet_per_user`. A user genuinely holds USD *and* EUR *and* BDT. |
| 2.3 | `LedgerService::post(JournalEntry)` — atomic, balanced (debits = credits enforced in code **and** by a DB constraint), `lockForUpdate` on affected accounts. **This is the permanent fix for C4**, not a patch. |
| 2.4 | `Money` value object — immutable, currency-aware, no float path in or out. Ban `(float)` on money in review. |
| 2.5 | **FX as a product**: `FxRateProvider` interface, rate snapshots stored per conversion, configurable spread, FX P&L to its own system account. Retire the hardcoded `usd_rate` values in `WalletCurrencyService` and move the currency catalog to the database. |
| 2.6 | Migrate every existing flow onto `LedgerService` — send money, bank transfer, MFS, bill pay, airtime, gift card, education fee, micro-finance, remittance, donation, savings, loans, investments, cards, crypto |
| 2.7 | Reconciliation job: ledger vs provider balances, daily, with alerting |
| 2.8 | Delete `WalletFlowService::record()` once every caller is migrated |

**Do this before the security fixes.** C4 lives inside `WalletFlowService::record()`, which this phase
deletes. Patching code you are about to remove is wasted work.

---

### Phase 3 — Security and compliance foundations · 2 weeks

| # | Finding | Fix |
|---|---|---|
| 3.1 | **C1** — unauthenticated wallet minting via `POST /wallet/add-money/webhook` | Fail **closed** when the secret is unset. Move out of `env()` into `config/`. Assert `amount` and `currency` match the intent exactly. |
| 3.2 | **C2** — email-only account takeover | Global rate limiting (there is currently **zero** `throttle` in the entire app). Per-challenge attempt counters, destroy after 3–5 failures. Require a real second factor before `/auth/verify-otp` mints a token. Make `remaining_attempts` truthful instead of decorative. |
| 3.3 | **C3** — PIN bypass when no PIN is set | One `PinVerifier`, fail-closed, with lockout. Replaces all 5 duplicate `assertPin()` copies and `AuthLegacyController:162`. |
| 3.4 | ~~**C4** — double-spend~~ | **Already fixed structurally in Phase 2.3.** Add the concurrency regression test here. |
| 3.5 | **Split admins from customers** | New `admins` table + guard. Today an admin is a `users` row, reachable through the mobile API — so C2 applies to admin accounts. Add `spatie/laravel-permission`, mandatory 2FA, login throttle + IP allowlist. Free pre-launch; an account migration after. |
| 3.6 | Sanctum | Create `config/sanctum.php` with a real `expiration` (today: none → tokens never expire while the API claims `expires_in: 3600`). Revoke prior tokens on login. Implement the app-side refresh that `/auth/refresh` already supports but nothing calls. |
| 3.7 | Idempotency | Make `Idempotency-Key` **mandatory** on money routes (today: no header → no protection). |
| 3.8 | Config hygiene | Move every `env()` out of controllers — under `config:cache` they return `null`, which would silently re-disable the 3.1 fix. Add `config/cors.php`. Move `POST /auth/check-token` behind `auth:sanctum`. |
| 3.9 | Module kill-switches | `EnforceModuleSettings` guards `api/v1/wallet/*`, but live service routes are `api/v1/<module>/*`. **The toggles have never protected the real endpoints.** |
| 3.10 | **Compliance module** | KYC tiers with per-tier limits, sanctions/PEP screening hook, transaction monitoring rules, immutable audit log wired into `FinancialOperationAudit` (which exists and is currently written by nothing). |

---

### Phase 4 — Provider abstraction · 2 weeks

| # | Task |
|---|---|
| 4.1 | `CardProviderInterface` — extract Strowallet behind it; split the 1,885-line `VirtualCardController` |
| 4.2 | `CryptoProviderInterface` — rebuilt from scratch behind one contract (Circle, Binance or another provider). The old crypto module (Circle wallets, Binance USDT top-up) was removed on 2026-09-18; see `database/migrations/2026_09_18_000000_drop_crypto_tables.php`. |
| 4.3 | `KycProviderInterface` — Didit behind it |
| 4.4 | `PayoutProviderInterface` — bank / MFS rails |
| 4.5 | Uniform provider plumbing: retries with backoff, circuit breaker, timeouts, **webhook signature verification on every provider**, a provider-event log, and sandbox/live switching per provider |
| 4.6 | Contract tests per provider using recorded fixtures — so provider work stops requiring live API calls |

---

### Phase 5 — Merchant product · 4 weeks · **new build**

Per F3 this is greenfield. Recommended scope for v1:

| # | Task |
|---|---|
| 5.1 | Merchant domain: `merchants`, `merchant_users` (staff + roles), business KYB, settlement accounts. **Merchants are not `users` rows with a role flag** — do not repeat the admin mistake. |
| 5.2 | Merchant onboarding: business KYB, document upload, approval workflow in the admin panel |
| 5.3 | Acceptance: static + dynamic QR, payment intent/charge API, in-app "pay merchant" flow |
| 5.4 | **Fee engine (MDR)** — per merchant, per method, per currency. This is the revenue model; it needs to be data-driven, not hardcoded. |
| 5.5 | Settlement: batch cycles, merchant balance, hold/rolling reserve, settlement reports |
| 5.6 | Payouts to the merchant's bank via `PayoutProviderInterface` |
| 5.7 | **Refunds and disputes** — full and partial, with correct ledger reversal entries |
| 5.8 | Merchant app: build `MerchantStack` (it does not exist), plus merchant screens — today `apps/merchant` is a dead shell. Decide: rebuild in place, or regenerate from the cleaned shared package. |
| 5.9 | Merchant-facing reporting and a CSV/API export |

---

### Phase 6 — Admin panel (Filament) · 4 weeks

Execute `ADMIN-PANEL-PLAN.md`. Stack is already Laravel 12 / PHP 8.3 ✅, and Phase 3.5 has already
delivered the `admins` table, guard, 2FA and DB-backed roles, so it starts on correct foundations.

Recap: the current panel has 181 routes but only **17 real write actions**, all config CRUD. There is
**no KYC approve/reject, no user ban, no wallet freeze, no balance adjust, no transaction reversal, no
ticket reply**. It is a read-only report browser. The job is building the backoffice that was never built.

| Step | Work |
|---|---|
| 6.1 | Install Filament, wire to the `admin` guard + permissions from 3.5 |
| 6.2 | Read-only Resources: Users, Merchants, Ledger, Transactions, KYC, Cards, Crypto, Tickets |
| 6.3 | Port the 17 config writes |
| 6.4 | **Operational Actions** (new): KYC approve/reject, user ban, wallet freeze, balance adjust, transaction reversal, merchant approval, refund, ticket reply — each with confirmation, a required reason, and an audit record |
| 6.5 | **Maker-checker** on every money action — one admin requests, another approves |
| 6.6 | Treasury view: system accounts, FX position, provider float, reconciliation breaks |
| 6.7 | Delete the old panel + the 11 MB vendored theme + the dead `menu.json` (whose `permission` arrays are enforced nowhere) |

Do not port the agent module — Phase 1.1 removed it.

---

### Phase 7 — Tests · 2 weeks · **the launch gate**

Today: 4 test files, 2 of them Laravel's stock `ExampleTest`. Only `KycStatusSupportTest` and
`KycWebhookFlowTest` are real. **Nothing covers money.**

For a wallet this is the single biggest launch risk — bigger than any individual finding, because
without tests nothing stops the fixed bugs from returning.

- **Ledger invariants** — every entry balances; no account goes negative unless explicitly permitted; property-based tests over random operation sequences
- **Concurrency** — parallel debits on one account (the C4 scenario), parallel FX conversions
- Multi-currency: hold, convert, spend across currencies; rounding at every supported exponent (0, 2, 3 decimals)
- Auth: OTP attempt limits, rate limiting, token expiry, refresh
- Webhooks: signature required, amount tampering rejected, replay ignored
- Idempotency: replay returns the cached response and never double-charges
- Merchant: charge → settle → payout → refund, end to end
- Provider contract tests against recorded fixtures

---

### Phase 8 — Platform hardening · 2 weeks

- Error monitoring (Sentry), structured logging, **no PII in logs**
- Backup + restore drill — actually restore one
- Load test: concurrent debits on one account, FX under load
- Move `APP_URL` off the `trycloudflare.com` tunnel to real infrastructure
- Split `ServiceModuleController` (6,556 lines) and `WalletFundingController` (4,029 lines)
- Mobile: guard the unprotected `JSON.parse` in `secureStore.ts` (corrupt data currently hard-crashes launch); replace `UserStack`'s `Object.entries(screens).map()` with a typed route list (and its missing `key` prop); move the auth token off `globalThis.__nyzen_session`
- API versioning + deprecation policy — you will need it once apps are in stores
- Admin theme licensing confirmed (moot if Filament); KYC/AML review per target jurisdiction

---

## 3. Timeline

| Phase | Work | Duration |
|---|---|---|
| 0 | Secrets | 0.5 day |
| 1 | Scope reset (agent removal, junk, workspaces, squash) | 1 week |
| 2 | ⭐ Ledger + real multi-currency + FX | 3 weeks |
| 3 | Security + compliance foundations | 2 weeks |
| 4 | Provider abstraction | 2 weeks |
| 5 | Merchant product (new build) | 4 weeks |
| 6 | Admin panel (Filament) | 4 weeks |
| 7 | Tests | 2 weeks |
| 8 | Platform hardening | 2 weeks |
| | **Sequential total** | **~20 weeks** |

**Parallelisable.** With 2–3 developers, Phases 4/5/6 overlap and testing runs continuously:
**~12–14 weeks**.

### Suggested MVP cut

If 20 weeks is too long, launch narrower rather than shakier:

| Launch v1 | Defer to v2 |
|---|---|
| Phases 0, 1, 2, 3, 7 (**non-negotiable**) | Merchant (Phase 5) |
| 2–3 currencies done properly | Crypto (keep it off until Phase 4) |
| Cards via Strowallet (Phase 4.1 only) | Extra card/payout providers |
| Admin v1: read-only + KYC approve + user ban + freeze | Full backoffice, maker-checker, treasury |

That is roughly **10 weeks** to a defensible launch.

**Phase 7 cannot be cut.** Launching a wallet with no tests on money movement is the one shortcut I
would push back on.

---

## 4. Decisions I need

| # | Question | My recommendation |
|---|---|---|
| **D1** | **Fake bank accounts (F2)** — remove the feature, or integrate a real BaaS partner? | **Remove for v1.** Add it back only with a real provider. |
| **D2** | **Which currencies at launch?** Today 4 are hardcoded. "Global" needs a data-driven catalog and a real list. | Launch with 3–4 done properly; make adding one a config change, not a deploy |
| **D3** | **Merchant in v1, or v2?** It is a 4-week greenfield build. | **v2** — unless the client's business case depends on it |
| **D4** | **Crypto at launch?** Decided: the old module was removed on 2026-09-18. Crypto adds travel-rule and licensing exposure. | **Off at launch**; rebuilt in v2 with compliance in place |
| **D5** | **Target jurisdictions?** Drives KYC tiers, limits, sanctions screening, and licensing. "Global" is not an answer a compliance module can be built against. | Name the first 2–3 markets |
| **D6** | **Team size?** Drives 20 weeks vs 12–14. | — |
| **D7** | **Is the GitHub repo public?** (Phase 0.6) | — |

---

## 5. What to start today

1. **Phase 0 — rotate the keys.** Half a day. The only live risk right now.
2. **Phase 1.1 — agent removal.** What you asked for, and now genuinely zero-risk: no users, no data,
   no release sequencing, no in-flight transactions. Just deletion.

Give me **D1** and **D3** and I can run Phase 1 straight through into Phase 2.

---

## 6. One honest note

The gap between what this codebase is and "global multi-currency banking system with virtual cards" is
**large** — mainly F1: the multi-currency wallet is a display trick over a single balance, and the
schema that could support it was deliberately removed in March.

The good news is that you are pre-launch, which is the only time this is fixable at reasonable cost.
The ledger rebuild in Phase 2 is 3 weeks now. After launch, with real balances, it is a months-long
migration with money at risk.

**Build the ledger first. Everything else is easier afterwards, and nothing is safe before it.**
