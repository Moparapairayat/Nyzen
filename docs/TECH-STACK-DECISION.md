# Backend Tech Stack — Should It Stay Laravel?

**Date:** 2026-09-16 · **Question:** Use a "next level" stack instead of Laravel for the rebuild?
**Short answer:** **The stack was never the problem. Switching languages fixes nothing you actually have.**
**Status:** Opinion + evidence. No code changed.

---

## 1. The evidence that settles this

Before comparing stacks, look at what I measured in the current code:

### Backend — PHP's safety features were never switched on

| Check | Result |
|---|---|
| Files with `declare(strict_types=1)` | **0 out of 170** |
| Static analysis (PHPStan / Larastan / Psalm) | **None configured** |
| CI pipeline | **None** |
| Test files | 4 — and 2 are Laravel's stock `ExampleTest` |

Without `strict_types`, PHP silently coerces types. `"100"` becomes `100`, `100.5` becomes `100`.
**That is precisely how `(float)` money arithmetic spread through `WalletFlowService` unchecked, and
how five divergent copies of `assertPin()` survived.** PHP 8.3 could have caught a lot of it. It was
never asked to.

### Frontend — you already have TypeScript, and typing is off there too

| Check | Result |
|---|---|
| `tsconfig.json` | `"strict": true` … but **`"noImplicitAny": false`** |
| `any` in the shared package | **1,196 occurrences** |
| `Record<string, any>` in the API service layer alone | **353** |

This is the decisive data point.

> "Move to TypeScript for type safety" — **you already have TypeScript, and it is 1,196 `any`s deep.**

The exact stack people would recommend as the "next level" upgrade is already in this project, and the
same problems appeared in it. **The language was never the constraint. The engineering process was.**

A Go or Rust rewrite by the same process produces a Go or Rust codebase with the same problems — just
in a language where fewer people in your market can fix them.

---

## 2. What switching would actually cost you, specifically

This is not abstract. Concrete losses from last session's analysis:

| Cost | Impact |
|---|---|
| **The 11 provider integrations** (~3,781 lines) | In Laravel they **port** almost unchanged. In another language they are a **full rewrite**, plus re-testing against 11 sandboxes: Strowallet, Didit, Circle, Binance, Dodo, Reloadly ×2, bKash, Resend, OneSignal, CurrencyAPI. **+3–4 weeks and real risk.** |
| **Filament** for the admin panel | Laravel-only. Elsewhere you hand-build the backoffice or bolt on React-Admin. **+3–4 weeks.** |
| **Your own fluency** | You built this in Laravel. Learning a new language *while building a financial ledger* is the highest-risk combination available. |
| **Hiring in Bangladesh** | PHP/Laravel and Node have by far the deepest talent pools there. Go, Rust and Elixir are much thinner. Your client has to maintain this after you. |
| **Eloquent + migrations + queues + scheduler** | Mature and already understood. In Go you assemble the equivalent from parts. |

**Total switching tax: roughly +6–8 weeks**, on a project whose real problems are architectural.

---

## 3. Honest look at the candidates

| Stack | Genuine strength | Why not here |
|---|---|---|
| **Laravel 12 / PHP 8.3** *(current)* | Filament, Eloquent, your fluency, BD hiring, providers already written | Weak typing **by default** — but that is configurable, see §4 |
| **NestJS / TypeScript** | Shared contract types with the React Native app — structurally fixes the 134-screen coupling problem | Lose Filament + the provider port. And your existing TS is 1,196 `any`s deep — the language did not save you before |
| **Go** | Fast, simple deploys, great concurrency | Concurrency was never your bottleneck — the double-spend bug is solved by `SELECT FOR UPDATE`, not goroutines. No decimal in stdlib. No admin framework. Thin BD hiring pool |
| **Java/Kotlin + Spring** | Native `BigDecimal`, the genuine incumbent in core banking, mature | Heavy for a small team. Slow iteration. Overkill at your stage |
| **.NET 8/9** | Native `decimal`, excellent tooling | Same as Java, plus the thinnest BD ecosystem of the three |
| **Rust / Axum** | Strongest correctness guarantees available | Slow to build in, tiny hiring pool. Wrong trade before product-market fit |
| **Elixir / Phoenix** | Superb concurrency and fault tolerance | Solves a problem you do not have. Very thin BD hiring pool |
| **Polyglot** (Go/Rust ledger + Laravel rest) | Theoretically ideal | Two stacks, two deploys, network hop inside your money path, for a team that may be one person. **Over-engineering** |

### On the one genuinely good argument for switching

**NestJS is the only candidate with a real, specific benefit for your situation:** a shared TypeScript
contract package between backend and the React Native app. That would structurally prevent the problem
I found — 134 screen files reading raw backend `snake_case` fields, with `source_total_debit` appearing
47 times inside UI code.

That is a real advantage and I will not dismiss it.

But it is achievable in Laravel too: generate an OpenAPI spec from the backend, generate TypeScript
types from the spec, and the app consumes only generated types. Same guarantee, without losing Filament
or rewriting 11 provider integrations.

---

## 4. What "next level" actually means here

The upgrade you need is **not a language**. It is the engineering discipline that was never applied.
Every one of these is available in Laravel today:

| # | Upgrade | Effect |
|---|---|---|
| 1 | `declare(strict_types=1)` in **every** file, enforced by CI | PHP stops silently coercing. Kills the class of bug that produced float money |
| 2 | **PHPStan / Larastan at level 9 (max)**, CI-blocking | Catches type errors, undefined properties, wrong array shapes — statically. This is the single biggest quality jump available |
| 3 | **`brick/money`** + integer minor units, `(float)` on money banned in review | Multi-currency correctness (JPY 0 decimals, BHD 3, USD 2) |
| 4 | **Pest**, tests written with the code, coverage gate on money paths | The actual launch gate |
| 5 | **CI pipeline** — Pint, PHPStan, Pest on every push | None exists today |
| 6 | **OpenAPI contract**, TS types generated for the app | Fixes the 134-screen coupling |
| 7 | **Double-entry ledger**, balances derived not mutated | Structurally eliminates the double-spend race |
| 8 | **DB constraints**: `CHECK` that postings balance, unique keys, FKs | The database refuses invalid money even if code is wrong |
| 9 | Architecture tests (Pest Arch) — no provider SDK in controllers, no controller over 300 lines | Stops the codebase re-decaying |

Items 1, 2 and 5 take **about two days** and would have prevented a large share of what the audit found.

That is what "next level" looks like for a fintech backend. A team with items 1–9 on Laravel ships a
safer system than a team without them on Rust.

---

## 5. My recommendation

### Stay on Laravel 12 / PHP 8.3 — with items 1–9 from §4 mandatory from commit one.

Reasons, in order of weight:

1. **The problems were process, not stack** — proven by 0/170 `strict_types`, no PHPStan, no CI, and a
   TypeScript frontend that is 1,196 `any`s deep
2. **Filament** saves 3–4 weeks on the backoffice you have to build anyway
3. **The 11 provider integrations port instead of being rewritten** — saves 3–4 weeks and avoids
   re-testing 11 sandboxes
4. **Your fluency** — do not learn a language while building a ledger
5. **BD hiring** — your client maintains this after you

You are not choosing between "old stack" and "next level." You are choosing between **Laravel with real
engineering** and **a new language with the same process that produced this codebase**. The first is
strictly better.

### If you still want to switch, NestJS is the only one I would sign off on

Pick it **only** if the shared-TypeScript-contract benefit matters more to you than Filament and the
provider port. Accept +6–8 weeks. Do **not** pick Go, Rust, Java, .NET or Elixir for this project — the
things they are good at are not the things going wrong here.

### Do not do polyglot

A separate Go/Rust ledger service is the right answer at a scale you are nowhere near. Today it means
two stacks, two deploys and a network hop in the middle of your money path.

---

## 6. Where a stack change *would* be justified

So this is not a blanket "never switch," here is what would actually change my answer:

- You need sustained **>10,000 requests/second** — Laravel is not the tool. You are pre-launch with zero users.
- You have a **team that is already strong in Go/Java** — then use their fluency. You do not.
- A **regulator or partner mandates** a specific stack — possible in some licensed-banking contexts. Worth asking, given the "global banking" target.
- You need **hard real-time** guarantees — payments do not.

None of these is true today. If one becomes true later, extracting the ledger into its own service is a
deliberate future step — much easier from a clean Laravel codebase with a real ledger than from what
exists now.

---

## 7. One line

**Keep Laravel. Add `strict_types`, PHPStan level 9, Pest, CI, `brick/money` and a double-entry ledger.**

That combination is a bigger upgrade than any language change on this list — and it costs days, not
months.

### The two-day head start

Before writing a single line of the new backend, set up:

```
1. declare(strict_types=1) enforced by CI
2. PHPStan/Larastan level 9, CI-blocking
3. Pest + a coverage gate on money paths
4. Pint with a committed pint.json
5. GitHub Actions running all four on every push
```

Then everything built afterwards lands inside guardrails, instead of needing an audit like this one in
six months.
