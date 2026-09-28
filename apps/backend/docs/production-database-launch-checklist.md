# Production Database Launch Checklist

Use this checklist before any public launch of the NyZen user app.

## 1. Backup and rollback first

Run a full database backup before changing schema or running any backfill.

- MySQL logical backup
- storage backup for uploaded files
- `.env` backup
- restore drill on a separate database

Do not run production migrations without a tested restore path.

## 2. Required migration and backfill commands

From `d:\NyZen\apps\backend`:

```powershell
php artisan migrate --force
php artisan transactions:backfill-operational --chunk=500
php artisan pii:backfill-operational --chunk=500
php artisan transactions:backfill-bank-transfer-meta-pii --chunk=500
php artisan transactions:reconcile-operational --limit=5000
```

## 3. Readiness gate

Run the production readiness command:

```powershell
php artisan db:production-readiness
```

Expected result:

- `Database production readiness: PASS`
- `Blockers = 0`
- `Pending migrations = 0`
- `Open reconciliation issues = 0`
- `Missing operational rows = 0`
- `Orphan operational rows = 0`
- `PII gap rows = 0`

For machine-readable output:

```powershell
php artisan db:production-readiness --json
```

## 4. Scheduler requirements

The following scheduler-driven jobs must be active in production:

- `kyc:reconcile`
- `kyc:prune`
- `fx:sync`
- `bank-accounts:charge-monthly-fees`
- `loans:process-installments`
- `investments:process-lifecycle`
- `savings:process-lifecycle`
- `transactions:reconcile-operational`
- `statements:send-monthly`
- `remittances:process-manual`
- `microfinance:process-manual`
- `mfs:alert-overdue` (reports wallet transfers waiting to be sent; they are paid out by hand)
- `cashout:process-manual`

Verify scheduled jobs:

```powershell
php artisan schedule:list
```

## 5. Production database expectations

Before launch, confirm:

- all core tables exist
- all critical indexes exist
- no pending migrations
- no unresolved reconciliation issues
- no ledger-to-domain sync gaps
- no orphan operational rows
- no active/settled loans without installments
- no PII companion backfill gaps

## 6. Manual spot checks

Run spot checks on live-like data:

- recent transactions open in history
- statement generation for monthly and custom ranges
- one sample from each normalized financial type:
  - loan
  - loan_repayment
  - cash_out
  - mfs
  - bill_pay
  - gift_card
  - airtime
  - education_fee
  - microfinance
  - donation
- masked account numbers render correctly
- notifications and statement email preferences persist

## 7. Residual production work outside the database

The database can pass readiness and still fail production if these are not done:

- provider-specific reconciliation for each external partner
- load and concurrency testing on write-heavy endpoints
- backup/restore runbook verified by drill
- infrastructure monitoring and slow-query review

Treat database readiness as a launch gate, not as a replacement for operational testing.
