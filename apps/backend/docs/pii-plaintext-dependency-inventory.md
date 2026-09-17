# PII Plaintext Dependency Inventory

Date: 2026-03-11

This document tracks the remaining intentional plaintext dependencies after phase 1 and phase 2 of the PII hardening rollout.

## Current policy

- Generic history, statement, and transaction details: masked-first
- Operational search for sensitive fields: hash-first exact match
- Banking and savings summary/list surfaces: masked-first
- Explicit owner credential surfaces: plaintext still allowed

## Remaining plaintext dependencies

### Banking

1. `user_bank_accounts.account_number`
- Used by: bank account details and bank account success screens
- Reason: these are explicit owner credential screens where full receiving details are the primary function
- Current safer companion fields:
  - `account_number_encrypted`
  - `account_number_hash`
  - `account_number_last4`
  - serialized `masked_account_number`

2. `bank_beneficiaries.account_number`
- Used by: bank transfer creation/edit flows
- Reason: transfer form must submit the real destination account number
- Current safer companion fields:
  - `account_number_encrypted`
  - `account_number_hash`
  - `account_number_last4`
  - serialized `masked_account_number`

3. Bank transfer transaction meta
- Raw value still present in some historical records
- Newer records additionally store:
  - `masked_account_number`
  - `account_number_hash`
  - `account_number_last4`
- Generic history/details/search now prefer masked/hash values

### Savings

1. `savings_plans.account_number`
- Used by: internal plan reference, due-payment resolution, explicit copy path on success screen
- Masked-first now applies to:
  - savings list
  - savings details
  - savings success display
- Full value is still available for explicit copy/use flows

## Planned phase 3

1. Feature-specific owner screens
- Add explicit "Reveal" or "Copy full details" interaction
- Remove default plaintext rendering even on owner screens

2. Write-path tightening
- Prefer encrypted source fields over long-term plaintext persistence
- Reduce controller and serializer reliance on raw account fields

3. Plaintext deprecation review
- Field-by-field compatibility audit
- Backward-safe migration plan
- Remove or null legacy plaintext columns only after all read/write paths are cut over

## Not yet in scope

- Full KYC/profile PII encryption redesign
- Provider-specific payload encryption at rest
- Field-level deterministic encryption for partial-match search
