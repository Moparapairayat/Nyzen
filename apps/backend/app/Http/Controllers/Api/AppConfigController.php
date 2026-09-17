<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppFaq;
use App\Models\AppModuleSetting;
use App\Models\AppPolicy;
use Illuminate\Http\JsonResponse;

class AppConfigController extends Controller
{
    public function generalSetting(): JsonResponse
    {
        return response()->json([
            'app_name' => config('app.name', 'NyZen'),
            'currency' => 'USD',
            'support_email' => config('mail.from.address'),
            'timezone' => config('app.timezone'),
        ]);
    }

    public function policies(): JsonResponse
    {
        $policies = AppPolicy::query()
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map(fn (AppPolicy $item): array => [
                'id' => $item->id,
                'key' => $item->key,
                'title' => $item->title,
                'content' => $item->content,
            ])
            ->values()
            ->all();

        return response()->json([
            'policies' => $policies,
        ]);
    }

    public function faq(): JsonResponse
    {
        $faq = AppFaq::query()
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map(fn (AppFaq $item): array => [
                'id' => $item->id,
                'question' => $item->question,
                'answer' => $item->answer,
            ])
            ->values()
            ->all();

        return response()->json([
            'faq' => $faq,
        ]);
    }

    public function moduleSetting(): JsonResponse
    {
        $setting = AppModuleSetting::current();

        return response()->json([
            'module_setting' => $setting,
        ]);
    }

    public function language(string $key): JsonResponse
    {
        return response()->json([
            'key' => $key,
            'translations' => [],
        ]);
    }

    public function limitCharge(): JsonResponse
    {
        return response()->json([
            'limits' => [
                'daily_transfer_limit' => 10000,
                'daily_payment_limit' => 8000,
            ],
            'charges' => [
                'wallet_transfer' => 0,
                'bill_pay_flat' => 0,
            ],
        ]);
    }
}
