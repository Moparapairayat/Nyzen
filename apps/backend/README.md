# NyZen Backend (Laravel + MySQL)

This backend is set up for:
- Laravel `12`
- MySQL as primary database

## 1) Configure MySQL

Edit `.env` if needed:

```env
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=nyzen
DB_USERNAME=root
DB_PASSWORD=
```

Create the database in MySQL:

```sql
CREATE DATABASE nyzen CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

## 2) Run Backend

```bash
composer install
php artisan key:generate
php artisan migrate
php artisan serve
```

## 3) URLs

- App/API base: `http://127.0.0.1:8000`
- Health API: `http://127.0.0.1:8000/api/health`

## 4) Core API (v1)

Base prefix: `/api/v1`

- Auth:
  - `POST /auth/register`
  - `POST /auth/login`
  - `GET /auth/me` (Bearer token)
  - `POST /auth/logout` (Bearer token)
- Wallet:
  - `GET /wallet`
  - `POST /wallet/top-up`
  - `POST /wallet/withdraw`
  - `GET /wallet/transactions`
- Transactions:
  - `GET /transactions`
  - `POST /transactions`
  - `GET /transactions/{id}`
- KYC:
  - `GET /kyc`
  - `POST /kyc`
  - `GET /kyc/{id}`
  - `POST /kyc/{id}/resubmit`

## 5) Notes

- `routes/api.php` is enabled in `bootstrap/app.php`.
- Token auth is implemented with Laravel Sanctum (`auth:sanctum`).
