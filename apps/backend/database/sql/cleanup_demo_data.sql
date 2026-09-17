-- NyZen demo/test data cleanup
-- Safe by default:
-- 1. This script runs inside a transaction
-- 2. It previews matching rows
-- 3. It ends with ROLLBACK
-- Review the preview, then replace the final ROLLBACK with COMMIT when you are ready

START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS target_demo_users;

CREATE TEMPORARY TABLE target_demo_users AS
SELECT
    id,
    name,
    email,
    phone,
    username
FROM users
WHERE email = 'test@example.com'
   OR email = 'didit.test@nyzen.space'
   OR email LIKE '%@nyzen.test'
   OR email LIKE '%@example.test'
   OR username REGEXP '^(smtest|airtest|sm_sender_|sm_receiver_)'
   OR name IN ('Test User', 'Didit Test', 'Send Money Test User')
   OR name LIKE 'Reloadly Airtime Test %'
   OR name LIKE 'Smoke Sender %'
   OR name LIKE 'Smoke Receiver %';

-- Preview which users will be affected
SELECT * FROM target_demo_users ORDER BY id;

-- Preview related row counts before delete
SELECT 'sessions' AS table_name, COUNT(*) AS row_count
FROM sessions
WHERE user_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'personal_access_tokens', COUNT(*)
FROM personal_access_tokens
WHERE tokenable_type = 'App\\Models\\User'
  AND tokenable_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'password_reset_tokens', COUNT(*)
FROM password_reset_tokens
WHERE email IN (SELECT email FROM target_demo_users)
UNION ALL
SELECT 'api_idempotency_keys', COUNT(*)
FROM api_idempotency_keys
WHERE user_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'request_moneys', COUNT(*)
FROM request_moneys
WHERE requester_id IN (SELECT id FROM target_demo_users)
   OR recipient_user_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'recipient_favorites', COUNT(*)
FROM recipient_favorites
WHERE user_id IN (SELECT id FROM target_demo_users)
   OR recipient_user_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'kyc_access_logs', COUNT(*)
FROM kyc_access_logs
WHERE user_id IN (SELECT id FROM target_demo_users)
   OR (actor_type = 'user' AND actor_id IN (SELECT id FROM target_demo_users))
UNION ALL
SELECT 'kyc_webhook_events', COUNT(*)
FROM kyc_webhook_events
WHERE user_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'support_ticket_replies', COUNT(*)
FROM support_ticket_replies
WHERE user_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'support_ticket_attachments', COUNT(*)
FROM support_ticket_attachments
WHERE user_id IN (SELECT id FROM target_demo_users)
UNION ALL
SELECT 'users', COUNT(*)
FROM users
WHERE id IN (SELECT id FROM target_demo_users);

-- Remove non-cascading / null-on-delete leftovers first
DELETE FROM sessions
WHERE user_id IN (SELECT id FROM target_demo_users);

DELETE FROM personal_access_tokens
WHERE tokenable_type = 'App\\Models\\User'
  AND tokenable_id IN (SELECT id FROM target_demo_users);

DELETE FROM password_reset_tokens
WHERE email IN (SELECT email FROM target_demo_users);

DELETE FROM api_idempotency_keys
WHERE user_id IN (SELECT id FROM target_demo_users);

DELETE FROM request_moneys
WHERE requester_id IN (SELECT id FROM target_demo_users)
   OR recipient_user_id IN (SELECT id FROM target_demo_users);

DELETE FROM recipient_favorites
WHERE user_id IN (SELECT id FROM target_demo_users)
   OR recipient_user_id IN (SELECT id FROM target_demo_users);

DELETE FROM kyc_access_logs
WHERE user_id IN (SELECT id FROM target_demo_users)
   OR (actor_type = 'user' AND actor_id IN (SELECT id FROM target_demo_users));

DELETE FROM kyc_webhook_events
WHERE user_id IN (SELECT id FROM target_demo_users);

DELETE FROM support_ticket_replies
WHERE user_id IN (SELECT id FROM target_demo_users);

DELETE FROM support_ticket_attachments
WHERE user_id IN (SELECT id FROM target_demo_users);

-- Everything else tied with cascadeOnDelete will be cleaned by deleting the users
DELETE FROM users
WHERE id IN (SELECT id FROM target_demo_users);

-- Post-delete preview inside the same transaction
SELECT
    (SELECT COUNT(*) FROM target_demo_users) AS targeted_users,
    (SELECT COUNT(*) FROM users WHERE id IN (SELECT id FROM target_demo_users)) AS users_remaining,
    (SELECT COUNT(*) FROM wallets WHERE user_id IN (SELECT id FROM target_demo_users)) AS wallets_remaining,
    (SELECT COUNT(*) FROM transactions WHERE user_id IN (SELECT id FROM target_demo_users)) AS transactions_remaining;

-- Replace with COMMIT after review
ROLLBACK;
