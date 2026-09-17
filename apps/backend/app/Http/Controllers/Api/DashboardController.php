<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\HomeScreenSetting;
use App\Models\KycSubmission;
use App\Services\BenefitOfferService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class DashboardController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly BenefitOfferService $benefitOffers,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $user = $request->user()->loadMissing('wallets', 'appPreference');
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = (string) ($walletSummary['active_currency'] ?? 'USD');
        $wallet = is_array($walletSummary['wallet'] ?? null) ? $walletSummary['wallet'] : [];

        $setting = HomeScreenSetting::current();
        $latestKyc = $this->resolveEffectiveKycSubmission((int) $user->id);

        [$firstName, $lastName] = $this->splitName((string) $user->name);
        $kv = $this->resolveKycFlag($latestKyc?->status);
        $avatarUrl = $this->publicAssetUrl($user->profile_photo_path);

        $banners = collect($setting->bannerItems())
            ->values()
            ->map(fn (array $banner, int $index): array => [
                'id' => (string) ($index + 1),
                'title' => $banner['title'] ?: 'New update',
                'heading' => $banner['title'] ?: 'New update',
                'sub_heading' => $banner['subtitle'] ?: 'Tap to learn more.',
                'badge' => $banner['badge'] ?: 'New',
                'action' => $banner['action'] ?: 'PromotionalOffersScreen',
                'color_start' => $banner['color_start'] ?: '#5A3DCC',
                'color_end' => $banner['color_end'] ?: '#8E44FF',
                'colors' => [
                    $banner['color_start'] ?: '#5A3DCC',
                    $banner['color_end'] ?: '#8E44FF',
                ],
            ])
            ->all();

        $offers = $this->benefitOffers
            ->listForUser($user, ['featured' => true, 'limit' => 6])['offers'];

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'firstname' => $firstName,
                'lastname' => $lastName,
                'username' => $user->username,
                'email' => $user->email,
                'mobile' => $user->phone,
                'country_code' => $user->country_code,
                'profile_photo_path' => $user->profile_photo_path,
                'image' => $avatarUrl,
                'avatar' => $avatarUrl,
                'image_url' => $avatarUrl,
                'profile_image' => $avatarUrl,
                'image_src' => $avatarUrl,
                'balance' => (float) ($wallet['available_balance'] ?? 0),
                'active_currency' => $activeCurrency,
                'kv' => $kv,
                'sv' => 1,
                'ev' => 1,
            ],
            'kyc_data' => [
                'status' => $latestKyc?->status,
                'tier' => $latestKyc?->tier,
                'rejection_reason' => $latestKyc?->rejection_reason,
                'rejection_reason_code' => $latestKyc?->rejection_reason_code,
                'rejection_reason_i18n' => $latestKyc?->rejection_reason_i18n,
                'can_retry' => in_array(strtolower((string) $latestKyc?->status), ['rejected', 'expired'], true),
                'submitted_at' => optional($latestKyc?->submitted_at)?->toIso8601String(),
                'reviewed_at' => optional($latestKyc?->reviewed_at)?->toIso8601String(),
            ],
            'home' => [
                'wallet_card_title' => (string) $setting->wallet_card_title,
                'wallet_card_gradient_light' => [
                    (string) $setting->wallet_light_start,
                    (string) $setting->wallet_light_mid,
                    (string) $setting->wallet_light_end,
                ],
                'wallet_card_gradient_dark' => [
                    (string) $setting->wallet_dark_start,
                    (string) $setting->wallet_dark_mid,
                    (string) $setting->wallet_dark_end,
                ],
                'quick_actions' => $setting->quickActions(),
                'services' => $setting->serviceItems(),
                'banners' => $banners,
                'offers' => $offers,
                'feature_tiles' => $setting->featureTiles(),
            ],
            'wallet' => [
                'available_balance' => (float) ($wallet['available_balance'] ?? 0),
                'current_balance' => (float) ($wallet['current_balance'] ?? 0),
                'ledger_balance' => (float) ($wallet['ledger_balance'] ?? 0),
                'currency' => (string) ($wallet['currency'] ?? $activeCurrency),
                'status' => (string) ($wallet['status'] ?? 'active'),
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $activeCurrency,
            'total_balance' => (float) ($walletSummary['total_balance'] ?? 0),
            'fx' => $walletSummary['fx'] ?? null,
            'banners' => $banners,
            'offers' => $offers,
        ]);
    }

    public function walletSummary(Request $request): JsonResponse
    {
        $requestedCurrency = $request->query('currency');
        $walletSummary = $this->walletFlow->summarizeWallets($request->user(), is_string($requestedCurrency) ? $requestedCurrency : null);
        $activeCurrency = (string) ($walletSummary['active_currency'] ?? 'USD');
        $wallet = is_array($walletSummary['wallet'] ?? null) ? $walletSummary['wallet'] : [];

        return response()->json([
            'wallet' => [
                'available_balance' => (float) ($wallet['available_balance'] ?? 0),
                'current_balance' => (float) ($wallet['current_balance'] ?? 0),
                'ledger_balance' => (float) ($wallet['ledger_balance'] ?? 0),
                'currency' => (string) ($wallet['currency'] ?? $activeCurrency),
                'status' => (string) ($wallet['status'] ?? 'active'),
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $activeCurrency,
            'total_balance' => (float) ($walletSummary['total_balance'] ?? 0),
            'fx' => $walletSummary['fx'] ?? null,
        ]);
    }

    /**
     * @return array{0:string,1:string}
     */
    private function splitName(string $name): array
    {
        $parts = preg_split('/\s+/', trim($name)) ?: [];
        $parts = array_values(array_filter($parts, static fn ($part) => $part !== ''));

        if ($parts === []) {
            return ['', ''];
        }

        $first = (string) ($parts[0] ?? '');
        $last = (string) implode(' ', array_slice($parts, 1));

        return [$first, $last];
    }

    private function resolveKycFlag(?string $status): int
    {
        $value = strtolower(trim((string) $status));

        return match ($value) {
            'approved', 'verified', 'success' => 1,
            'pending', 'submitted', 'processing', 'in_review', 'session_created', 'escalated' => 2,
            'rejected', 'declined', 'failed', 'expired' => 3,
            default => 0,
        };
    }

    private function resolveEffectiveKycSubmission(int $userId): ?KycSubmission
    {
        return KycSubmission::effectiveForUser($userId);
    }

    private function publicAssetUrl(?string $path): ?string
    {
        $cleanPath = trim((string) $path);
        if ($cleanPath === '') {
            return null;
        }

        $relativeUrl = Storage::disk('public')->url($cleanPath);
        if (
            str_starts_with($relativeUrl, 'http://')
            || str_starts_with($relativeUrl, 'https://')
        ) {
            return $relativeUrl;
        }

        return url($relativeUrl);
    }
}
