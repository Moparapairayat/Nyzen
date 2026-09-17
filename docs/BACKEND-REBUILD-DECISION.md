# Backend Rebuild — My Honest Take

**Date:** 2026-09-16 · **Question:** Keep the frontend (UI/UX), remove the backend fully and rebuild it?
**Short answer:** **The instinct is right. "Fully remove" is the wrong execution.**
**Status:** Opinion + numbers. No code changed.

---

## 1. The numbers first

### Backend — 55,078 lines

| Part | Lines | Verdict |
|---|---|---|
| Api controllers | 22,159 | **Rebuild** — bloated orchestration + serialization (`ServiceModuleController` alone is 6,556) |
| Services (all) | 19,308 | **Split** — see below |
| Migrations | 5,552 | **Rebuild** — squashing anyway; 29 of 66 are patches |
| Blade admin views | 3,921 | **Delete** — Filament replaces it |
| Models | 3,351 | **Mostly rebuild** — schema changes with the ledger |
| Admin controllers | 2,740 | **Delete** — Filament replaces it |
| Console commands | 1,280 | Port selectively |
| Routes | 688 | Rebuild |

### Inside Services — the part actually worth keeping

| Provider integration | Lines |
|---|---|
| ReloadlyAirtimeService | 642 |
| DodoPaymentsService | 587 |
| ReloadlyGiftCardService | 487 |
| StrowalletVirtualCardService | 447 |
| DiditService | 445 |
| BkashPaymentService | 301 |
| CircleDeveloperWalletService | 260 |
| ResendMailService | 210 |
| BinanceWalletService | 195 |
| CurrencyApiService | 137 |
| OneSignalService | 70 |
| **Total** | **~3,781** |

**This ~3,781 lines is the real asset.** It encodes 11 third-party API contracts: auth schemes, endpoint
shapes, webhook formats, error mapping, sandbox/live quirks. Recreating it means re-reading 11 sets of
provider docs and re-testing against 11 sandboxes. That is slow, and none of it is where the bugs are.

**Everything else — roughly 51,000 lines — is either being rebuilt or deleted in the existing plan
anyway.** So your instinct is closer to the existing plan than it might look.

---

## 2. But here is the problem with "keep the frontend as-is"

I checked how coupled the screens are to the backend. It is not good.

**134 of 216 screen files call `userService.` / `authService.` directly.** There is no adapter, no
anti-corruption layer. The backend's raw JSON shape **is** the UI's data model.

Counting raw `snake_case` backend field names appearing **inside screen files**:

| Field | Times used in screens |
|---|---|
| `created_at` | 130 |
| `status_text` | 103 |
| `settlement_eta` | 72 |
| `fx_label` | 62 |
| `new_balance` | 61 |
| `recipient_name` | 59 |
| `payout_currency` | 57 |
| `source_total_debit` | 47 |
| `created_at_diff` | 44 |
| `wallet_credit_amount` | 31 |

So "keep the frontend, rebuild the backend" is only cheap **if the new backend reproduces the old
contract exactly — including its quirks.**

And some of those quirks *encode the architecture we are trying to escape*. `source_total_debit`,
`fx_label` and `wallet_credit_amount` all come from the single-wallet-plus-FX-conversion model that
F1 in the master plan says has to go. Reproducing that contract faithfully means carrying the bad
model forward into the new backend.

### What "frontend stays" actually means

| Frontend part | Lines | Reality |
|---|---|---|
| **Screens / UI / UX** | **71,919** | ✅ **Keep.** This is the real asset — the design, flows, layouts, states |
| UI components | 2,631 | ✅ Keep |
| data / hooks / media | 1,747 | ✅ Keep |
| Navigation + auth | 365 | 🔧 Small fixes |
| **API service layer** | **7,374** | ❌ **Rewrite** against the new contract |
| Other services | 8,166 | 🔧 Mostly keep |

Plus the cleanup already on the list: ~2,000 dead mock lines in `client.ts`, 20 two-line shims,
`screennex.tsx`, the `UserStack` namespace-iteration anti-pattern.

**So: UI/UX survives. The service layer does not.** That is still a good trade — it is ~7,400 lines
against ~72,000 kept — but it should be said plainly rather than discovered in week 3.

---

## 3. Three ways to do this

### Option A — Refactor in place (Master Plan v2 as written)

Keep the Laravel app, rebuild the money core inside it.

- ✅ Never loses a working baseline; every step is testable
- ❌ Old patterns keep reasserting themselves. This codebase already produced five copies of
  `assertPin()`, two Cash Out implementations, and 6,556-line controllers. Refactoring in place means
  fighting that gravity continuously.
- **~20 weeks**

### Option B — Delete everything, start from zero

- ✅ Clean slate
- ❌ You throw away the 3,781 lines of provider integration and 11 sandbox setups for no reason —
  that code is not the problem
- ❌ No working reference while rebuilding; easy to silently drop business rules
- **~22–24 weeks**, and higher risk

### Option C — Fresh app, port the providers, contract-first ✅ **My recommendation**

New Laravel app. Ledger at the core from commit one. **Port** the 11 provider services (they move
almost unchanged, behind interfaces). Rebuild everything else. Define the API contract explicitly
before writing endpoints — and add a thin mapping layer in the app so screens stop reading raw
backend fields.

- ✅ Keeps what is valuable (providers, domain knowledge, the old app as a live reference)
- ✅ Correct foundations from day one — ledger, `Money`, integer minor units, provider interfaces,
  strict conventions — instead of retrofitting them
- ✅ Old backend keeps running as reference until the new one passes
- ✅ Fixes the frontend coupling **once**, instead of inheriting it forever
- ❌ Requires discipline about the contract, and ~1 week up front to define it
- **~16–18 weeks** — *faster than Option A*, because most of the v2 plan was already a rewrite, and a
  fresh app skips the migration-and-compatibility tax

---

## 4. Why Option C is faster than refactoring

Look at what Master Plan v2 was already going to do:

| v2 Phase | What it really was |
|---|---|
| 2 — Ledger, multi-currency, FX | Rewrite the money core |
| 3 — Security + admins split | Rewrite auth |
| 4 — Provider abstraction | Restructure the service layer |
| 6 — Admin panel (Filament) | Delete and rebuild admin |

That is already most of the backend. Option A additionally pays for keeping the old and new
co-existing during every one of those phases — dual code paths, compatibility shims, migrations that
convert a schema no one will keep.

Option C skips that tax. The difference is not "rewrite vs don't" — **it was always a rewrite.** The
choice is only whether it happens inside the old shell or in a clean one.

---

## 5. What the new backend should be

```
Fresh Laravel 12 app
├── Ledger core          double-entry, integer minor units, per user × currency
├── Domain modules       Accounts · Payments · FX · Cards · Crypto · Merchant · Compliance
├── Provider layer       ported services behind interfaces
│                        CardProvider(Strowallet) · CryptoProvider(Circle,Binance)
│                        KycProvider(Didit) · PayoutProvider · FxRateProvider(CurrencyAPI)
│                        MessagingProvider(Resend,OneSignal) · TopUpProvider(Reloadly)
├── API                  versioned /api/v1, contract defined first (OpenAPI)
├── Admin                Filament, separate admins table + guard
└── Tests                written alongside, not after
```

**Rules from commit one**, because these are exactly what failed the first time:

1. No money arithmetic outside the `Money` value object. No `(float)` on money, ever.
2. No balance writes outside `LedgerService`. Balances are derived, never mutated.
3. Every endpoint has a test before it merges.
4. No controller over ~300 lines.
5. Shared logic lives in one place — no second copy of `assertPin()`.
6. Every provider call goes through its interface; no provider SDK inside a controller.

---

## 6. Migration approach

Run both. Cut over module by module.

| Step | Work |
|---|---|
| 1 | Define the API contract (OpenAPI) — informed by the existing one, corrected where it leaks the old model |
| 2 | Build the ledger core + auth + accounts in the new app |
| 3 | Add a thin **API client layer** in the mobile app that maps the new contract to the shapes screens already expect — so UI files barely change |
| 4 | Port module by module: auth → wallet → send money → add money → cards → … Point the app at the new backend per module via a feature flag |
| 5 | When every module is ported, delete the old backend |

Step 3 is the key to protecting your UI/UX investment: one mapping layer absorbs the contract change,
instead of 134 screen files each absorbing it.

---

## 7. What you keep and what goes

| ✅ Keep | ❌ Rebuild / delete |
|---|---|
| All 216 screens, UI, UX, design (71,919 lines) | 22,159 lines of Api controllers |
| UI component library | 2,740 + 3,921 lines of admin (Filament) |
| Navigation, theming, i18n, currency/language stores | 5,552 lines of migrations |
| **11 provider integrations (~3,781 lines)** — ported | The single-wallet money model |
| Domain knowledge: fees, catalogs, KYC flow, taxonomy | The mobile API service layer (~7,374 lines) |
| The old backend as a live reference until cutover | ~2,000 dead mock lines in `client.ts` |

---

## 8. Revised timeline

| Phase | Work | Duration |
|---|---|---|
| 0 | **Secrets rotation** (unchanged, do first) | 0.5 day |
| 1 | API contract definition (OpenAPI) + scope decisions | 1 week |
| 2 | New app skeleton: ledger core, `Money`, auth, accounts, admins table | 3 weeks |
| 3 | Port provider integrations behind interfaces | 2 weeks |
| 4 | Money modules: wallet, send money, add money, transfers, FX | 3 weeks |
| 5 | Feature modules: cards, bills, airtime, gift cards, savings, loans, investments | 3 weeks |
| 6 | Mobile: new API client + mapping layer; repoint screens | 2 weeks |
| 7 | Admin panel (Filament) | 3 weeks |
| 8 | Tests (continuous, but a dedicated hardening block) | 2 weeks |
| 9 | Compliance, monitoring, load test, cutover | 2 weeks |
| | **Sequential** | **~16–18 weeks** |

With 2–3 developers: **~10–12 weeks** (phases 3/5/7 parallelise well).

Agent removal disappears as a task — the new backend simply never has it. Same for the fabricated
bank accounts, the mock layer, and the dead duplicate Cash Out implementation.

---

## 9. Where I would push back

Three things I would not let this decision quietly skip:

1. **The frontend is not clean either.** It is 86,534 lines with ~2,000 lines of dead mock API, 20
   pointless shims, a file of hallucinated invalid syntax, and a navigator that iterates a module
   namespace to register ~170 screens. "Frontend stays" should mean *the UI/UX stays* — the plumbing
   still needs the cleanup already listed.

2. **Do not rebuild without deciding the product questions first.** A rewrite makes the wrong product
   just as fast as the right one. Still open: which currencies, which markets, merchant in v1 or v2,
   crypto at launch or not, and what replaces the fabricated bank accounts.

3. **Tests are the whole point of doing this.** If the new backend ships without tests on money
   movement, you will have spent 16 weeks to arrive at the same place with newer code. Rule 3 in §5
   is the one that makes the rewrite worth it.

---

## 10. My recommendation in one line

**Yes — rebuild the backend. Fresh Laravel app, ledger at the core, port the 11 provider integrations,
define the contract first, and add a mapping layer in the app so your UI/UX survives intact.**

Not "delete everything" — that throws away the one part that is genuinely good.

### To start, I need

| # | Question | My recommendation |
|---|---|---|
| **D1** | Fabricated bank accounts — remove, or real BaaS partner? | Remove for v1 |
| **D2** | Currencies at launch? | 3–4, done properly, DB-driven |
| **D3** | Merchant in v1 or v2? | v2 |
| **D4** | Crypto at launch? (`CIRCLE_ENVIRONMENT=live` today) | Off at launch |
| **D5** | Target markets? Drives KYC tiers, limits, licensing | Name the first 2–3 |
| **D6** | Team size? Drives 16–18 weeks vs 10–12 | — |
| **D7** | Keep the existing API contract shape, or design it clean? | **Clean**, with a mobile mapping layer |

**Today, regardless of which option you pick: Phase 0 — rotate the leaked keys.** That risk is live now
and no rebuild decision changes it.
