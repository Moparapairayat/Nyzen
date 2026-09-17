<?php

namespace App\Http\Middleware;

use App\Models\AppModuleSetting;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnforceModuleSettings
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $setting = AppModuleSetting::current();

        if ((bool) $setting->maintenance_mode) {
            return $this->jsonBlocked(
                message: 'Service is temporarily unavailable due to maintenance.',
                status: 503,
                module: 'maintenance_mode',
            );
        }

        $path = ltrim((string) $request->path(), '/');

        if ($this->startsWith($path, 'api/v1/wallet') && ! (bool) $setting->wallet_enabled) {
            return $this->jsonBlocked(
                message: 'Wallet module is currently unavailable.',
                status: 423,
                module: 'wallet_enabled',
            );
        }

        if ($this->startsWith($path, 'api/v1/wallet/transfer') && ! (bool) $setting->transfer_enabled) {
            return $this->jsonBlocked(
                message: 'Transfer module is currently unavailable.',
                status: 423,
                module: 'transfer_enabled',
            );
        }

        if ($this->startsWith($path, 'api/v1/wallet/payment') && ! (bool) $setting->payment_enabled) {
            return $this->jsonBlocked(
                message: 'Payment module is currently unavailable.',
                status: 423,
                module: 'payment_enabled',
            );
        }

        if ($this->startsWith($path, 'api/v1/wallet/bill-pay') && ! (bool) $setting->bill_pay_enabled) {
            return $this->jsonBlocked(
                message: 'Bill-pay module is currently unavailable.',
                status: 423,
                module: 'bill_pay_enabled',
            );
        }

        if ($this->startsWith($path, 'api/v1/wallet/request-money') && ! (bool) $setting->request_money_enabled) {
            return $this->jsonBlocked(
                message: 'Request-money module is currently unavailable.',
                status: 423,
                module: 'request_money_enabled',
            );
        }

        if ($this->startsWith($path, 'api/v1/bank-transfer') && ! (bool) $setting->bank_transfer_enabled) {
            return $this->jsonBlocked(
                message: 'Bank-transfer module is currently unavailable.',
                status: 423,
                module: 'bank_transfer_enabled',
            );
        }

        if ($this->startsWith($path, 'api/v1/benefits') && ! (bool) $setting->benefits_enabled) {
            return $this->jsonBlocked(
                message: 'Benefits module is currently unavailable.',
                status: 423,
                module: 'benefits_enabled',
            );
        }

        if ($this->startsWith($path, 'api/v1/airtime') && ! (bool) $setting->airtime_enabled) {
            return $this->jsonBlocked(
                message: 'Airtime module is currently unavailable.',
                status: 423,
                module: 'airtime_enabled',
            );
        }

        return $next($request);
    }

    private function startsWith(string $value, string $prefix): bool
    {
        return str_starts_with($value, $prefix);
    }

    private function jsonBlocked(string $message, int $status, string $module): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'module' => $module,
        ], $status);
    }
}
