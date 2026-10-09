<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KycSubmission;
use App\Models\ProviderSetting;
use App\Models\StrowalletCardholder;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserBankAccount;
use App\Models\VirtualCard;
use App\Models\VirtualCardTransaction;
use App\Services\CardProfileException;
use App\Services\CardProviderUnreachable;
use App\Services\Ledger\LedgerService;
use App\Services\Ledger\Leg;
use App\Services\StrowalletCardholderService;
use App\Services\StrowalletVirtualCardService;
use App\Services\UserNotificationService;
use App\Services\WalletFlowService;
use App\Support\CardDataScrubber;
use App\Support\Money\Money;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class VirtualCardController extends Controller
{
    /** Card designs the app offers; the first is the default. */
    private const CARD_THEMES = ['nebula', 'sunset', 'signature', 'pulse', 'marble', 'aurora'];

    /** Set when the card partner didn't answer during this request, so no more is asked of it. */
    private bool $providerUnreachable = false;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
    ) {}

    public function index(
        Request $request,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $forceSync = $request->boolean('sync');
        $syncTransactions = $request->boolean('sync_transactions');
        $cards = $request->user()
            ->virtualCards()
            ->latest('id')
            ->get();

        // The list never waits long on the card partner: if it doesn't answer, or this takes more
        // than a few seconds, the rest are shown as last read.
        $started = microtime(true);
        $this->providerUnreachable = false;
        foreach ($cards as $card) {
            if ($this->providerUnreachable || microtime(true) - $started > 8) {
                break;
            }
            $this->syncCardFromProviderIfNeeded(
                $card,
                $strowallet,
                force: $forceSync,
                withTransactions: $syncTransactions,
                minimumIntervalSeconds: 90,
            );
        }

        return response()->json([
            'cards' => $cards->map(fn (VirtualCard $card) => $this->transformCard($card))->values(),
            'available_networks' => $strowallet->availableCardNetworks(),
            // What a top-up costs, so the app can show it before the customer confirms.
            'fund_fee' => [
                'fixed' => round((float) config('services.strowallet.card_fund_fee_fixed', 1.90), 2),
                'percent' => round((float) config('services.strowallet.card_fund_fee_percent', 2.0), 2),
            ],
            'issue_fee' => round((float) config('services.strowallet.card_issue_fee', 6), 2),
            'first_top_up' => round((float) config('services.strowallet.card_first_top_up', 4), 2),
            // How many cards a customer may hold at once, and how many they hold now.
            'card_limit' => [
                'max' => $this->maxCardsPerCustomer(),
                'active' => $cards->filter(fn (VirtualCard $card) => $this->countsTowardCardLimit($card, 'reloadable'))->count(),
            ],
            // Cards loaded once, for a trial, an ad account or a site not trusted with a real card.
            'one_time' => [
                'available' => $this->oneTimeCardsEnabled(),
                'networks' => $this->oneTimeNetworks(),
                'fee_fixed' => round((float) config('services.cards.one_time.fee_fixed', 3), 2),
                'fee_percent' => round((float) config('services.cards.one_time.fee_percent', 2), 2),
                'min_amount' => round((float) config('services.cards.one_time.min_amount', 5), 2),
                'max_amount' => round((float) config('services.cards.one_time.max_amount', 1000), 2),
                'max' => $this->maxOneTimeCards(),
                'active' => $cards->filter(fn (VirtualCard $card) => $this->countsTowardCardLimit($card, 'one_time'))->count(),
            ],
        ]);
    }

    /** A one-time card made up in sandbox while ZiiroPay has them paused. */
    private function isSimulatedCard(string $providerCardId): bool
    {
        return str_starts_with($providerCardId, 'sim_lite_');
    }

    /**
     * What the customer is told when the card partner refuses: its own reason, without our
     * plumbing ("Strowallet fund card failed with HTTP 422: ..."), and never a word about our
     * account with it running low, which is ours to fix.
     */
    private function customerMessage(RuntimeException $exception): string
    {
        $message = trim($exception->getMessage());
        if (! str_starts_with($message, 'Strowallet ')) {
            return $message;
        }
        $reason = trim((string) preg_replace('/^Strowallet .*?(failed with HTTP \d+|failed|returned invalid payload)[:.]?\s*/', '', $message));
        // Short of money, and not the card's own: that's our account with the card partner.
        if (preg_match('/insufficient|not enough|low balance/i', $reason) && ! preg_match('/card/i', $reason)) {
            Log::critical('The card partner says our balance is too low: top up ZiiroPay.', ['message' => $message]);

            return 'Card services are busy right now. Please try again in a little while.';
        }
        Log::warning('The card partner refused a request.', ['message' => $message]);
        if ($reason === '' || preg_match('/unexpected provider response|unsuccessful response|invalid payload|exception|sqlstate|stack trace/i', $reason)) {
            return 'Our card partner couldn’t do that just now. Please try again shortly.';
        }

        return $reason;
    }

    /**
     * What the card partner answered, kept for reference without the card number or code.
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function providerSnapshot(array $payload): array
    {
        return CardDataScrubber::scrub(Arr::only($payload, ['success', 'message', 'response', 'data']));
    }

    private function oneTimeCardsEnabled(): bool
    {
        return (bool) config('services.cards.one_time.enabled', false);
    }

    /** @return list<string> */
    private function oneTimeNetworks(): array
    {
        $networks = array_values(array_intersect(
            array_map('trim', explode(',', strtolower((string) config('services.cards.one_time.networks', 'visa,mastercard')))),
            StrowalletVirtualCardService::CARD_NETWORKS,
        ));

        return $networks !== [] ? $networks : ['visa'];
    }

    private function maxOneTimeCards(): int
    {
        return max(1, (int) config('services.cards.one_time.max_per_customer', 10));
    }

    /** What making a one-time card costs: ZiiroPay's 2.00 USD + 2%, plus our share. */
    private function oneTimeCardFee(float $amount): float
    {
        return round(
            (float) config('services.cards.one_time.fee_fixed', 3)
            + $amount * (float) config('services.cards.one_time.fee_percent', 2) / 100,
            2,
        );
    }

    /** ZiiroPay's spelling of the verified ID type for a one-time card. */
    private function oneTimeIdType(string $idType): string
    {
        $type = strtolower($idType);

        return match (true) {
            str_contains($type, 'passport') => 'passport',
            str_contains($type, 'driv') => 'driver_license',
            default => 'national_id',
        };
    }

    /** The card partner allows this many reloadable cards per customer at once. */
    private function maxCardsPerCustomer(): int
    {
        return max(1, (int) config('services.cards.max_per_customer', 3));
    }

    /** Every card of this kind the customer still holds, ordered or working: not one that failed or was closed. */
    private function countsTowardCardLimit(VirtualCard $card, string $kind): bool
    {
        return ($card->kind ?: 'reloadable') === $kind
            && ! in_array(strtolower((string) $card->status), ['failed', 'canceled', 'cancelled'], true);
    }

    public function show(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $card = $this->findUserCard($request, $id);
        $this->syncCardFromProviderIfNeeded(
            $card,
            $strowallet,
            force: $request->boolean('sync', true),
            withTransactions: $request->boolean('sync_transactions'),
        );

        return response()->json([
            'card' => $this->transformCard($card),
        ]);
    }

    /** The card profile questions: what's been answered, and where the card partner's check stands. */
    public function profile(Request $request): JsonResponse
    {
        $record = StrowalletCardholder::query()->where('user_id', $request->user()->id)->first();

        return response()->json($this->profilePayload($record));
    }

    /** Saves the answers and sends the card KYC straight away, so the partner's check starts now. */
    public function saveProfile(Request $request, StrowalletCardholderService $cardholders): JsonResponse
    {
        $validated = $request->validate([
            'occupation' => ['required', 'string', 'min:2', 'max:120'],
            'employment_status' => ['required', 'string', 'in:employed,self_employed,business_owner,student,unemployed,retired'],
            'account_purpose' => ['required', 'string', 'in:online_payments,subscriptions,travel,business_expenses,personal_spending'],
            'annual_income' => ['required', 'integer', 'min:0', 'max:100000000'],
            'monthly_volume' => ['required', 'integer', 'min:0', 'max:10000000'],
            'place_of_birth' => ['required', 'string', 'min:2', 'max:120'],
        ]);

        $user = $request->user();
        $cardholders->saveProfileAnswers($user, $validated);
        $message = null;
        try {
            $cardholders->ensureFor($user);
        } catch (RuntimeException $exception) {
            $message = $exception->getMessage();
        }

        $record = StrowalletCardholder::query()->where('user_id', $user->id)->first();

        return response()->json($this->profilePayload($record) + ['message' => $message]);
    }

    /**
     * @return array<string, mixed>
     */
    private function profilePayload(?StrowalletCardholder $record): array
    {
        $state = match (true) {
            $record === null || ! $record->hasProfileAnswers() => 'needs_answers',
            $record->status === StrowalletCardholder::REGISTERED => 'approved',
            $record->status === StrowalletCardholder::PENDING => 'in_review',
            $record->status === StrowalletCardholder::REJECTED => 'rejected',
            $record->status === StrowalletCardholder::FAILED => 'failed',
            default => 'answered',
        };

        return [
            'state' => $state,
            'answers' => $record === null ? null : [
                'occupation' => $record->occupation,
                'employment_status' => $record->employment_status,
                'account_purpose' => $record->account_purpose,
                'annual_income' => $record->annual_income,
                'monthly_volume' => $record->monthly_volume,
                'place_of_birth' => $record->place_of_birth,
            ],
        ];
    }

    public function store(
        Request $request,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        // One order at a time: two sent together would each pass the card limit before either
        // card exists.
        $lock = Cache::lock('card-order:'.$request->user()->id, 120);
        if (! $lock->get()) {
            return response()->json([
                'status' => 'error',
                'reason_code' => 'CARD_ORDER_IN_PROGRESS',
                'message' => 'Your other card order is still going through. Give it a moment.',
            ], 409);
        }
        try {
            return $this->placeCardOrder($request, $strowallet);
        } finally {
            $lock->release();
        }
    }

    private function placeCardOrder(
        Request $request,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $validated = $request->validate([
            'card_name' => ['nullable', 'string', 'max:120'],
            'holder_name' => ['nullable', 'string', 'max:140'],
            'legal_name' => ['nullable', 'string', 'max:140'],
            'first_name' => ['nullable', 'string', 'max:80'],
            'last_name' => ['nullable', 'string', 'max:80'],
            'email' => ['nullable', 'email', 'max:190'],
            'prefund_amount' => ['nullable', 'numeric', 'min:0'],
            'theme' => ['nullable', 'string', 'in:'.implode(',', self::CARD_THEMES)],
            'network' => ['nullable', 'string', 'in:'.implode(',', StrowalletVirtualCardService::CARD_NETWORKS)],
            // reloadable: topped up any time; one_time: loaded once when made, never topped up.
            'kind' => ['nullable', 'string', 'in:reloadable,one_time'],
        ]);
        $theme = (string) ($validated['theme'] ?? self::CARD_THEMES[0]);
        $oneTime = ($validated['kind'] ?? 'reloadable') === 'one_time';
        $networks = $oneTime ? $this->oneTimeNetworks() : $strowallet->availableCardNetworks();
        $network = (string) ($validated['network'] ?? $networks[0]);
        if (! in_array($network, $networks, true)) {
            throw ValidationException::withMessages([
                'network' => [ucfirst($network).' cards are not available right now.'],
            ]);
        }

        $user = $request->user();
        $kycStatus = KycSubmission::effectiveStatusForUser((int) $user->id);
        if (! KycSubmission::isApprovedStatus($kycStatus)) {
            throw ValidationException::withMessages([
                'card' => ['KYC must be approved before creating a virtual card.'],
            ]);
        }

        if ($oneTime && ! $this->oneTimeCardsEnabled()) {
            return response()->json([
                'status' => 'error',
                'reason_code' => 'ONE_TIME_UNAVAILABLE',
                'message' => 'One-time cards aren’t available right now. A reloadable card works today.',
            ], 422);
        }

        // Turned away before anything is charged: the card partner would refuse one more.
        $kind = $oneTime ? 'one_time' : 'reloadable';
        $max = $oneTime ? $this->maxOneTimeCards() : $this->maxCardsPerCustomer();
        $held = $user->virtualCards()->get()->filter(fn (VirtualCard $card) => $this->countsTowardCardLimit($card, $kind))->count();
        if ($held >= $max) {
            return response()->json([
                'status' => 'error',
                'reason_code' => 'CARD_LIMIT_REACHED',
                'message' => $oneTime
                    ? "You can have up to {$max} one-time cards at a time. Close one you’ve used up to make a new one."
                    : "You can have up to {$max} cards at a time. Close one you don't use to order a new one.",
                'card_limit' => ['max' => $max, 'active' => $held],
            ], 422);
        }

        $fullName = trim((string) (
            $validated['holder_name']
            ?? $validated['legal_name']
            ?? trim((string) ($validated['first_name'] ?? '')).' '.trim((string) ($validated['last_name'] ?? ''))
        ));
        if ($fullName === '') {
            $fullName = trim((string) $user->name) !== '' ? trim((string) $user->name) : 'NyZen User';
        }

        $cardName = trim((string) ($validated['card_name'] ?? ''));
        if ($cardName === '') {
            $first = trim((string) ($validated['first_name'] ?? ''));
            $cardName = $first !== '' ? "{$first} Card" : 'NyZen Card';
        }

        $virtualProvider = strtolower(trim((string) (
            ProviderSetting::resolve()?->virtual_card_provider
            ?: config('services.card_providers.virtual', 'strowallet')
        )));
        if ($virtualProvider !== 'strowallet') {
            throw ValidationException::withMessages([
                'card' => ['Virtual card provider is not set to Strowallet.'],
            ]);
        }

        // The owner is registered at Strowallet as a card holder before any money moves: a card
        // can't be ordered without it, and nothing is charged if it can't be done.
        $oneTimeId = null;
        try {
            if ($oneTime) {
                // No card KYC: only the verified ID, sent with the card itself.
                $identity = app(StrowalletCardholderService::class)->profileFor($user, (string) $user->email, requireSelfie: false, testDocument: $strowallet->isSandbox());
                $oneTimeId = ['number' => $identity['idNumber'], 'type' => $this->oneTimeIdType($identity['idType'])];
                // ZiiroPay would print any name; ours prints only the verified one.
                $fullName = trim($identity['firstName'].' '.$identity['lastName']);
            } else {
                app(StrowalletCardholderService::class)->ensureFor($user);
                if (strtolower((string) config('services.cards.provider', 'ziiropay')) === 'ziiropay') {
                    // Printed in the verified name, whatever name the app sends.
                    $identity = app(StrowalletCardholderService::class)->profileFor($user, (string) $user->email, requireSelfie: false, testDocument: $strowallet->isSandbox());
                    $fullName = trim($identity['firstName'].' '.$identity['lastName']);
                }
            }
        } catch (CardProfileException $exception) {
            return response()->json([
                'status' => 'error',
                'reason_code' => $exception->reasonCode,
                'message' => $exception->getMessage(),
            ], 422);
        } catch (RuntimeException $exception) {
            throw ValidationException::withMessages(['card' => [$this->customerMessage($exception)]]);
        }

        $issueFee = round(max((float) config('services.strowallet.card_issue_fee', 6), 0), 2);
        $firstTopUp = round(max((float) config('services.strowallet.card_first_top_up', 4), 0), 2);
        $prefundAmount = round(max((float) ($validated['prefund_amount'] ?? $firstTopUp), 0), 2);
        if ($oneTime) {
            // A one-time card holds exactly what it is loaded with, so the amount is the customer's.
            $min = (float) config('services.cards.one_time.min_amount', 5);
            $maxAmount = (float) config('services.cards.one_time.max_amount', 1000);
            if ($prefundAmount < $min || $prefundAmount > $maxAmount) {
                throw ValidationException::withMessages([
                    'prefund_amount' => [sprintf('Load a one-time card with $%s to $%s.', rtrim(rtrim(number_format($min, 2, '.', ''), '0'), '.'), rtrim(rtrim(number_format($maxAmount, 2, '.', ''), '0'), '.'))],
                ]);
            }
            $issueFee = $this->oneTimeCardFee($prefundAmount);
        } elseif ($prefundAmount < $firstTopUp) {
            throw ValidationException::withMessages([
                'prefund_amount' => [sprintf('A new card is loaded with at least $%s.', rtrim(rtrim(number_format($firstTopUp, 2, '.', ''), '0'), '.'))],
            ]);
        }

        $totalDebit = round($issueFee + $prefundAmount, 2);
        $wallet = $this->walletFlow->walletFor($user, 'USD');

        // The wallet pays first, under the ledger's lock, and only then is the card ordered:
        // otherwise requests sent together could each order a funded card from one balance.
        [$feeTx, $fundingTx] = DB::transaction(function () use ($user, $wallet, $issueFee, $prefundAmount): array {
            try {
                return [
                    $issueFee > 0
                        ? $this->walletFlow->record($user, $wallet, 'virtual_card_issue', 'debit', $issueFee, 0, -$issueFee, 'Virtual card issue fee')
                        : null,
                    $prefundAmount > 0
                        ? $this->walletFlow->record($user, $wallet, 'virtual_card_fund', 'debit', $prefundAmount, 0, -$prefundAmount, 'Initial card funding')
                        : null,
                ];
            } catch (ValidationException) {
                throw ValidationException::withMessages([
                    'amount' => ['Insufficient USD wallet balance for card issue and initial funding.'],
                ]);
            }
        });
        $giveBack = function () use ($user, $wallet, $feeTx, $fundingTx): void {
            foreach ([$feeTx, $fundingTx] as $paid) {
                if ($paid instanceof Transaction) {
                    $amount = abs((float) $paid->amount);
                    $this->walletFlow->record($user, $wallet, (string) $paid->type, 'credit', $amount, 0, $amount, 'Card order returned', [
                        'reversal_for' => $paid->tx_ref,
                    ], idempotencyKey: 'refund:'.$paid->tx_ref);
                }
            }
        };

        try {
            $providerPayload = $oneTimeId !== null
                ? $strowallet->createOneTimeCard(strtoupper($fullName), $prefundAmount, $network, $oneTimeId['number'], $oneTimeId['type'])
                : $strowallet->createVirtualCard($user, strtoupper($fullName), $prefundAmount, $network);
        } catch (CardProviderUnreachable $exception) {
            // No answer: the customer is paid back now, and someone checks the card partner's
            // dashboard for a card made anyway (freezing it there returns its money to us).
            $giveBack();
            Log::critical('Card order: card partner unreachable, customer refunded. Check ZiiroPay for a card made anyway.', [
                'user_id' => $user->id, 'kind' => $kind, 'network' => $network, 'amount' => $prefundAmount, 'at' => now()->toIso8601String(),
            ]);

            throw ValidationException::withMessages([
                'card' => ['We couldn’t reach our card partner, so no card was made and your money is back. Try again in a moment.'],
            ]);
        } catch (RuntimeException $exception) {
            $giveBack();

            throw ValidationException::withMessages([
                'card' => [$this->customerMessage($exception)],
            ]);
        }

        $providerCardId = $this->extractProviderCardId($providerPayload);
        if ($providerCardId === '') {
            $giveBack();

            throw ValidationException::withMessages([
                'card' => ['Card provider did not return a card ID. Please try again.'],
            ]);
        }

        $providerStatus = $this->normalizeSandboxCardStatus(
            $this->extractProviderStatus($providerPayload, 'active'),
        );
        $providerReference = $this->extractProviderReference($providerPayload);

        $card = DB::transaction(function () use (
            $user,
            $wallet,
            $theme,
            $network,
            $cardName,
            $fullName,
            $virtualProvider,
            $providerCardId,
            $providerPayload,
            $providerStatus,
            $providerReference,
            $issueFee,
            $prefundAmount,
            $totalDebit,
            $feeTx,
            $fundingTx,
            $kind
        ): VirtualCard {
            $card = VirtualCard::create([
                'user_id' => $user->id,
                'wallet_id' => $wallet->id,
                'name' => $cardName,
                'holder_name' => strtoupper($fullName),
                'provider' => $virtualProvider,
                'kind' => $kind,
                'provider_card_id' => $providerCardId,
                'provider_customer_id' => $this->extractProviderCustomerId($providerPayload),
                'status' => $providerStatus,
                'currency' => 'USD',
                'balance' => $prefundAmount,
                'controls' => [
                    'freeze_card' => false,
                    'online_enabled' => true,
                    'atm_enabled' => false,
                ],
                'meta' => [
                    'provider_status' => $providerStatus,
                    'provider_reference' => $providerReference,
                    'provider_card_user_id' => $this->extractProviderCardUserId($providerPayload),
                    'provider_payload_last' => $this->providerSnapshot($providerPayload),
                    'provider_created_at' => now()->toIso8601String(),
                    'issue_fee' => $issueFee,
                    'prefund_amount' => $prefundAmount,
                    'total_debit' => $totalDebit,
                    'theme' => $theme,
                    'brand' => $network,
                ],
            ]);

            foreach ([$feeTx, $fundingTx] as $paid) {
                if ($paid instanceof Transaction) {
                    $paid->update(['meta' => array_merge((array) $paid->meta, [
                        'card_id' => $card->id,
                        'provider_card_id' => $providerCardId,
                    ])]);
                }
            }

            if ($fundingTx instanceof Transaction) {

                VirtualCardTransaction::create([
                    'virtual_card_id' => $card->id,
                    'user_id' => $user->id,
                    'transaction_id' => $fundingTx->tx_ref,
                    'provider_ref' => $providerReference,
                    'type' => 'top_up',
                    'direction' => 'credit',
                    'amount' => $prefundAmount,
                    'currency' => 'USD',
                    'merchant' => 'Initial funding',
                    'note' => 'Card issuance prefund',
                    'status' => 'completed',
                    'meta' => [
                        'wallet_reference' => $fundingTx->tx_ref,
                        'provider_payload' => $this->providerSnapshot($providerPayload),
                    ],
                    'posted_at' => now(),
                ]);
            }

            return $card;
        });

        if (! $this->isStrowalletSandboxMode() && ! $this->isSimulatedCard($providerCardId)) {
            try {
                $detailsPayload = $strowallet->fetchCardDetails($providerCardId);
                $card = $this->syncCardFromProviderDetails($card, $detailsPayload);
            } catch (RuntimeException) {
                // Keep the card record even when provider detail sync is temporarily unavailable.
            }
        }

        $this->notifyCardEvent(
            $user,
            $card->fresh() ?? $card,
            'Virtual card created',
            ($card->fresh() ?? $card)->status === 'active'
                ? 'Your new virtual card is ready to use.'
                : 'Your new virtual card is being made. We’ll let you know the moment it’s ready.',
            'virtual_card_created',
        );

        return response()->json([
            'message' => 'Virtual card created successfully.',
            'card' => $this->transformCard($card->fresh() ?? $card),
            'charged' => [
                'issue_fee' => $issueFee,
                'prefund_amount' => $prefundAmount,
                'total' => $totalDebit,
            ],
        ], 201);
    }

    public function addFund(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:180'],
            // Which balance pays: dollars, or USDT turned into dollars one for one.
            'source_currency' => ['nullable', 'string', 'in:USD,USDT'],
        ]);

        $user = $request->user();
        $card = $this->findUserCard($request, $id);
        if (in_array(strtolower($card->status), ['canceled', 'cancelled'], true)) {
            throw ValidationException::withMessages([
                'card' => ['Canceled card cannot be funded.'],
            ]);
        }
        if ($card->kind === 'one_time') {
            throw ValidationException::withMessages([
                'card' => ['A one-time card can’t be topped up. Make a new one for another payment.'],
            ]);
        }
        TransactionPin::verify($user, (string) $validated['pin']);

        $amount = round((float) $validated['amount'], 2);
        $source = strtoupper((string) ($validated['source_currency'] ?? 'USD'));
        $wallet = $this->walletFlow->walletFor($user, $source);
        // The card gets the whole amount; Strowallet's funding fee is paid on top of it.
        $fee = self::cardFundFee($amount);

        $providerCardId = trim((string) $card->provider_card_id);
        if ($providerCardId === '') {
            throw ValidationException::withMessages([
                'card' => ['Provider card reference is missing.'],
            ]);
        }

        // The wallet pays first, under the ledger's lock, and only then is the card funded:
        // checking the balance and debiting afterwards let parallel requests fund the card
        // several times over with money the wallet did not have.
        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'virtual_card_fund',
            'debit',
            $amount,
            $fee,
            -round($amount + $fee, 2),
            $validated['note'] ?? ($source === 'USDT' ? 'Card top-up from USDT' : 'Virtual card top-up'),
            [
                'card_id' => $card->id,
                'provider_card_id' => $providerCardId,
                'source_currency' => $source,
                'card_fund_fee' => $fee,
            ],
        );

        try {
            $providerPayload = $strowallet->fundCard($providerCardId, $amount);
        } catch (CardProviderUnreachable) {
            // Maybe loaded, maybe not: the money stays paid until the card's history says which.
            $row = $this->holdUnconfirmed($user, $card, 'top_up', $amount, (string) $tx->tx_ref, $validated['note'] ?? null, ['source_currency' => $source, 'fee' => $fee]);

            return response()->json([
                'message' => 'We’re confirming this top-up with our card partner. If it didn’t go through, the money comes back to your wallet.',
                'card' => $this->transformCard($card->fresh() ?? $card),
                'transaction' => $this->mapTransactionRow($row->fresh(['card'])),
                'pending' => true,
            ], 202);
        } catch (RuntimeException $exception) {
            $this->walletFlow->record(
                $user,
                $wallet,
                'virtual_card_fund',
                'credit',
                round($amount + $fee, 2),
                $fee,
                round($amount + $fee, 2),
                'Virtual card top-up returned',
                [
                    'card_id' => $card->id,
                    'provider_card_id' => $providerCardId,
                    'reversal_for' => $tx->tx_ref,
                ],
                idempotencyKey: 'refund:'.$tx->tx_ref,
            );

            throw ValidationException::withMessages([
                'card' => [$this->customerMessage($exception)],
            ]);
        }

        // ZiiroPay loads a card a little later: counted on the card once its history shows it, and
        // paid back if it shows it failed.
        if ($this->withdrawalsSettleLater($strowallet) && $this->answerIsPending($providerPayload)) {
            $row = VirtualCardTransaction::create([
                'virtual_card_id' => $card->id,
                'user_id' => $user->id,
                'transaction_id' => $tx->tx_ref,
                'provider_ref' => $this->extractProviderReference($providerPayload),
                'type' => 'top_up',
                'direction' => 'credit',
                'amount' => $amount,
                'currency' => strtoupper((string) $card->currency),
                'merchant' => 'Wallet Top-up',
                'note' => $validated['note'] ?? null,
                'status' => 'pending',
                'meta' => ['wallet_reference' => $tx->tx_ref, 'source_currency' => $source, 'fee' => $fee, 'provider_payload' => $this->providerSnapshot($providerPayload)],
                'posted_at' => now(),
            ]);

            return response()->json([
                'message' => 'Your top-up is on its way to your card. It usually takes a few minutes.',
                'card' => $this->transformCard($card->fresh() ?? $card),
                'transaction' => $this->mapTransactionRow($row->fresh(['card'])),
                'pending' => true,
            ], 202);
        }

        // Paid in USDT, loaded in dollars: the FX position takes the USDT and gives the dollars, so
        // the card float stays in dollars, as the card provider holds it.
        if ($source === 'USDT') {
            $this->moveUsdtFloatToDollars($user, $amount, (string) $tx->tx_ref);
        }

        $providerNewBalance = $this->extractProviderBalance($providerPayload);
        $providerStatus = $this->normalizeSandboxCardStatus(
            $this->extractProviderStatus(
                $providerPayload,
                (string) data_get($card->meta, 'provider_status', $card->status),
            ),
        );
        $providerReference = $this->extractProviderReference($providerPayload);

        $row = null;
        DB::transaction(function () use (
            $user,
            $card,
            $amount,
            $validated,
            $providerNewBalance,
            $providerStatus,
            $providerReference,
            $providerPayload,
            $tx,
            &$row
        ): void {
            $card->refresh();
            $card->update([
                'balance' => $providerNewBalance !== null
                    ? round(max($providerNewBalance, 0), 2)
                    : round((float) $card->balance + $amount, 2),
                'status' => $providerStatus,
                'meta' => array_merge((array) $card->meta, [
                    'provider_status' => $providerStatus,
                    'provider_fund_reference' => $providerReference,
                    'provider_fund_last_payload' => $this->providerSnapshot($providerPayload),
                    'provider_fund_last_at' => now()->toIso8601String(),
                ]),
            ]);

            $row = VirtualCardTransaction::create([
                'virtual_card_id' => $card->id,
                'user_id' => $user->id,
                'transaction_id' => $tx->tx_ref,
                'provider_ref' => $providerReference,
                'type' => 'top_up',
                'direction' => 'credit',
                'amount' => $amount,
                'currency' => strtoupper((string) $card->currency),
                'merchant' => 'Wallet Top-up',
                'note' => $validated['note'] ?? null,
                'status' => 'completed',
                'meta' => [
                    'wallet_reference' => $tx->tx_ref,
                    'provider_payload' => $this->providerSnapshot($providerPayload),
                ],
                'posted_at' => now(),
            ]);
        });

        if (! $row instanceof VirtualCardTransaction) {
            throw new RuntimeException('Card funding transaction could not be saved.');
        }

        return response()->json([
            'message' => 'Card funded successfully.',
            'card' => $this->transformCard($card->fresh() ?? $card),
            'transaction' => $this->mapTransactionRow($row->fresh(['card'])),
            'new_balance' => (float) ($wallet->fresh()->balance ?? 0),
        ]);
    }

    /** A card's own preferences: its name, design, spending caps and alerts. */
    public function settings(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate([
            'card_name' => ['nullable', 'string', 'min:1', 'max:22'],
            'theme' => ['nullable', 'string', 'in:'.implode(',', self::CARD_THEMES)],
            'daily_limit' => ['nullable', 'numeric', 'min:1', 'max:100000'],
            'monthly_limit' => ['nullable', 'numeric', 'min:1', 'max:1000000'],
            'spend_alerts' => ['nullable', 'boolean'],
            'decline_alerts' => ['nullable', 'boolean'],
            'freeze_on_cap' => ['nullable', 'boolean'],
        ]);

        $card = $this->findUserCard($request, $id);
        if (in_array(strtolower($card->status), ['canceled', 'cancelled'], true)) {
            throw ValidationException::withMessages(['card' => ['Canceled card cannot be updated.']]);
        }

        $meta = (array) $card->meta;
        $settings = $this->cardSettings($card);
        // A cap sent as null means "no cap"; one left out stays as it was.
        foreach (['daily_limit', 'monthly_limit'] as $cap) {
            if ($request->exists($cap)) {
                $settings[$cap] = isset($validated[$cap]) ? round((float) $validated[$cap], 2) : null;
            }
        }
        foreach (['spend_alerts', 'decline_alerts', 'freeze_on_cap'] as $alert) {
            if (array_key_exists($alert, $validated) && $validated[$alert] !== null) {
                $settings[$alert] = (bool) $validated[$alert];
            }
        }
        if ($settings['daily_limit'] !== null && $settings['monthly_limit'] !== null
            && $settings['daily_limit'] > $settings['monthly_limit']) {
            throw ValidationException::withMessages(['daily_limit' => ['The daily cap cannot be more than the monthly cap.']]);
        }

        $meta['settings'] = $settings;
        if (! empty($validated['theme'])) {
            $meta['theme'] = $validated['theme'];
        }
        $updates = ['meta' => $meta];
        if (! empty($validated['card_name'])) {
            $updates['name'] = trim((string) $validated['card_name']);
        }
        $card->update($updates);

        return response()->json([
            'message' => 'Card settings saved.',
            'card' => $this->transformCard($card->fresh() ?? $card),
            'settings' => $settings,
        ]);
    }

    /**
     * @return array{daily_limit: ?float, monthly_limit: ?float, spend_alerts: bool, decline_alerts: bool, freeze_on_cap: bool}
     */
    private function cardSettings(VirtualCard $card): array
    {
        $saved = (array) data_get($card->meta, 'settings', []);

        return [
            'daily_limit' => isset($saved['daily_limit']) ? (float) $saved['daily_limit'] : null,
            'monthly_limit' => isset($saved['monthly_limit']) ? (float) $saved['monthly_limit'] : null,
            'spend_alerts' => ($saved['spend_alerts'] ?? true) !== false,
            'decline_alerts' => ($saved['decline_alerts'] ?? true) !== false,
            // The card partner can't hold a payment at our caps; freezing the card is the one
            // real stop, so a customer can ask for it.
            'freeze_on_cap' => ($saved['freeze_on_cap'] ?? false) === true,
        ];
    }

    /**
     * Tells the holder about card payments that have just come in from the provider, as their
     * settings ask, and warns when spending passes a cap. The provider cannot hold a payment
     * at NyZen's caps, so a cap is a warning, not a block.
     *
     * @param  list<VirtualCardTransaction>  $fresh
     */
    private function alertOnNewCardPayments(VirtualCard $card, array $fresh, ?StrowalletVirtualCardService $strowallet = null): void
    {
        $user = $card->user()->first();
        if (! $user instanceof User || $fresh === []) {
            return;
        }
        $settings = $this->cardSettings($card);

        foreach ($fresh as $row) {
            $declined = (bool) preg_match('/declin|fail|reject/', strtolower((string) $row->status));
            if ($declined && $settings['decline_alerts']) {
                $this->notifyCardEvent($user, $card, 'Card payment declined',
                    sprintf('%.2f %s at %s was declined%s.', (float) $row->amount, $row->currency, $row->merchant ?: 'a merchant',
                        ($reason = data_get($row->meta, 'decline_reason')) ? ': '.$reason : ''),
                    'virtual_card_declined');
            } elseif (! $declined && $row->direction === 'debit' && $settings['spend_alerts']) {
                $this->notifyCardEvent($user, $card, 'Card payment',
                    sprintf('%.2f %s at %s.', (float) $row->amount, $row->currency, $row->merchant ?: 'a merchant'),
                    'virtual_card_spend');
            }
        }

        $spentSince = fn ($from): float => (float) VirtualCardTransaction::query()
            ->where('virtual_card_id', $card->id)
            ->where('direction', 'debit')
            ->whereNotIn('type', ['withdraw'])
            ->whereRaw("LOWER(status) NOT LIKE '%declin%' AND LOWER(status) NOT LIKE '%fail%'")
            ->where('posted_at', '>=', $from)
            ->sum('amount');
        $caps = [
            ['daily_limit', now()->startOfDay(), 'today'],
            ['monthly_limit', now()->startOfMonth(), 'this month'],
        ];
        $meta = (array) $card->meta;
        foreach ($caps as [$key, $from, $period]) {
            $cap = $settings[$key];
            $warnedKey = 'cap_warned_'.$key;
            $periodId = $from->toDateString();
            if ($cap === null || ($meta[$warnedKey] ?? null) === $periodId) {
                continue;
            }
            $spent = $spentSince($from);
            if ($spent > $cap) {
                $frozen = $settings['freeze_on_cap'] && $strowallet !== null && $this->freezeForCap($card, $strowallet);
                $this->notifyCardEvent($user, $card, $frozen ? 'Card frozen: spending cap passed' : 'Spending cap passed',
                    sprintf('You have spent %.2f %s on this card %s, over your %.2f cap.', $spent, $card->currency, $period, $cap)
                    .($frozen ? ' We froze the card, as you asked. Unfreeze it in the app when you need it.' : ''),
                    'virtual_card_cap_passed');
                $meta = array_merge((array) ($card->fresh()?->meta ?? $meta), [$warnedKey => $periodId]);
            }
        }
        $card->update(['meta' => $meta]);
    }

    public function controls(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $validated = $request->validate([
            'freeze' => ['nullable', 'boolean'],
            'online_enabled' => ['nullable', 'boolean'],
            'atm_enabled' => ['nullable', 'boolean'],
        ]);

        if (
            ! array_key_exists('freeze', $validated)
            && ! array_key_exists('online_enabled', $validated)
            && ! array_key_exists('atm_enabled', $validated)
        ) {
            throw ValidationException::withMessages([
                'controls' => ['At least one control field is required.'],
            ]);
        }

        $card = $this->findUserCard($request, $id);
        if (in_array(strtolower($card->status), ['canceled', 'cancelled'], true)) {
            throw ValidationException::withMessages([
                'card' => ['Canceled card cannot be updated.'],
            ]);
        }

        $meta = (array) $card->meta;
        $controls = array_merge([
            'freeze_card' => false,
            'online_enabled' => true,
            'atm_enabled' => false,
        ], (array) $card->controls);

        if (array_key_exists('freeze', $validated)) {
            $providerCardId = trim((string) $card->provider_card_id);
            if ($providerCardId === '') {
                throw ValidationException::withMessages([
                    'card' => ['Provider card reference is missing.'],
                ]);
            }

            try {
                $providerPayload = $strowallet->setFreezeStatus($providerCardId, (bool) $validated['freeze']);
                $meta['provider_control_last_payload'] = $this->providerSnapshot($providerPayload);
                $meta['provider_status'] = $this->extractProviderStatus(
                    $providerPayload,
                    $validated['freeze'] ? 'frozen' : 'active',
                );
            } catch (RuntimeException $exception) {
                throw ValidationException::withMessages([
                    'card' => [$this->customerMessage($exception)],
                ]);
            }

            $controls['freeze_card'] = (bool) $validated['freeze'];
            $card->status = $controls['freeze_card'] ? 'frozen' : 'active';
        }

        if (array_key_exists('online_enabled', $validated)) {
            $controls['online_enabled'] = (bool) $validated['online_enabled'];
        }

        if (array_key_exists('atm_enabled', $validated)) {
            $controls['atm_enabled'] = false;
        }

        $meta['provider_control_last_at'] = now()->toIso8601String();

        $card->update([
            'controls' => $controls,
            'status' => $card->status,
            'meta' => $meta,
        ]);

        if (array_key_exists('freeze', $validated)) {
            $updatedCard = $card->fresh() ?? $card;
            $isFrozen = (bool) $controls['freeze_card'];
            $this->notifyCardEvent(
                $request->user(),
                $updatedCard,
                $isFrozen ? 'Virtual card frozen' : 'Virtual card active again',
                $isFrozen
                    ? 'Your virtual card has been frozen. Transactions are temporarily blocked.'
                    : 'Your virtual card has been unfrozen and is ready for new transactions.',
                $isFrozen ? 'virtual_card_frozen' : 'virtual_card_unfrozen',
            );
        }

        return response()->json([
            'message' => 'Card controls updated successfully.',
            'card' => $this->transformCard($card->fresh() ?? $card),
        ]);
    }

    /**
     * Strowallet's card webhook. It is unsigned, so the secret in the URL only routes it and
     * nothing in it is believed on its own: a card is re-read from Strowallet, and money goes
     * back to a customer only after Strowallet confirms the failure.
     */
    public function providerWebhook(Request $request, ?string $token = null, ?StrowalletVirtualCardService $strowallet = null): JsonResponse
    {
        $strowallet = $strowallet ?? app(StrowalletVirtualCardService::class);
        $expected = trim((string) (config('services.ziiropay.webhook_token') ?: config('services.strowallet.webhook_token', '')));

        if ($expected !== '') {
            $provided = $token ?? (string) $request->query('token', '') ?: (string) $request->header('X-Webhook-Token', '');
            if ($provided === '' || ! hash_equals($expected, $provided)) {
                return response()->json(['message' => 'Unknown webhook.'], 404);
            }
        }

        // Verification ping (ZiiroPay "Verify & Save" test)
        if ($request->isMethod('GET') || $request->input('event') === 'ping' || (empty($request->all()) && ! $request->has('cardId'))) {
            return response()->json(['received' => true, 'message' => 'Webhook verified.'], 200);
        }

        $event = strtolower(trim((string) $request->input('event', '')));
        $reference = trim((string) $request->input('reference', ''));
        $card = $this->cardForWebhook(trim((string) $request->input('cardId', '')), $reference);
        if (! $card instanceof VirtualCard) {
            return response()->json(['received' => true, 'matched' => false]);
        }

        match (true) {
            $event === 'virtualcard.created.failed' => $this->settleFailedCardOrder($card, $strowallet),
            $event === 'virtualcard.topup.failed' => $this->settleFailedTopUp($card, $reference, $strowallet),
            $event === 'virtualcard.withdrawal.success' => $this->settlePendingWithdrawals($card, $strowallet, [
                $reference => is_numeric($request->input('credited')) ? (float) $request->input('credited') : null,
            ]),
            str_contains($event, 'terminated') => $this->markCardClosedByProvider($card, $strowallet),
            default => $this->syncCardFromProviderIfNeeded($card, $strowallet, force: true, withTransactions: true),
        };

        if ($event === 'virtualcard.created.complete') {
            $owner = $card->user()->first();
            if ($owner instanceof User) {
                $this->notifyCardEvent($owner, $card->fresh() ?? $card, 'Your card is ready', 'Your virtual card is active and ready to use.', 'virtual_card_ready');
            }
        }

        return response()->json(['received' => true, 'matched' => true]);
    }

    private function cardForWebhook(string $providerCardId, string $reference): ?VirtualCard
    {
        if ($providerCardId !== '') {
            $card = VirtualCard::query()->where('provider_card_id', $providerCardId)->first();
            if ($card instanceof VirtualCard) {
                return $card;
            }
        }
        if ($reference !== '') {
            $row = VirtualCardTransaction::query()->where('provider_ref', $reference)->first();
            if ($row instanceof VirtualCardTransaction) {
                return VirtualCard::query()->find($row->virtual_card_id);
            }

            return VirtualCard::query()->where('meta->provider_reference', $reference)->first();
        }

        return null;
    }

    /** A card Strowallet couldn't make: once it confirms that, the order is paid back in full. */
    /**
     * A card still being made: active, it's announced; failed, the order is paid back. Checked on
     * the schedule, so the webhook isn't needed.
     */
    public function settleNewCard(VirtualCard $card, StrowalletVirtualCardService $strowallet): void
    {
        if ($this->isSimulatedCard((string) $card->provider_card_id)) {
            return;
        }
        // A card not found while still being made may just not be listed yet: only after an hour
        // does "no such card" mean it was never made.
        $this->settleFailedCardOrder($card, $strowallet, notFoundMeansFailed: $card->created_at !== null && $card->created_at->lt(now()->subHour()));
        $card->refresh();
        if ($card->status === 'failed') {
            return;
        }
        $this->syncCardFromProviderIfNeeded($card, $strowallet, force: true);
        $card->refresh();
        if ($card->status === 'active' && ! data_get($card->meta, 'ready_notified_at')) {
            $card->update(['meta' => array_merge((array) $card->meta, ['ready_notified_at' => now()->toIso8601String()])]);
            if ($owner = $card->user()->first()) {
                $this->notifyCardEvent($owner, $card, 'Your card is ready', 'Your virtual card is active and ready to use.', 'virtual_card_ready');
            }
        }
    }

    private function settleFailedCardOrder(VirtualCard $card, StrowalletVirtualCardService $strowallet, bool $notFoundMeansFailed = true): void
    {
        try {
            // ZiiroPay puts the card under response.card_detail; Strowallet at the top.
            $payload = $strowallet->fetchCardDetails((string) $card->provider_card_id);
            $status = strtolower($this->extractProviderStatus($payload, '', $this->extractCardDetailsPayload($payload)));
        } catch (RuntimeException $exception) {
            // Only Strowallet saying it has no such card counts; a timeout proves nothing.
            if (! $notFoundMeansFailed || ! str_contains($exception->getMessage(), 'HTTP 404')) {
                return;
            }
            $status = 'failed';
        }
        if (! in_array($status, ['failed', 'declined', 'rejected', 'terminated'], true)) {
            return;
        }
        $owner = $card->user()->first();
        if (! $owner instanceof User) {
            return;
        }

        DB::transaction(function () use ($card, $owner): void {
            $paid = Transaction::query()
                ->where('user_id', $owner->id)
                ->whereIn('type', ['virtual_card_issue', 'virtual_card_fund'])
                ->where('direction', 'debit')
                ->where('meta->card_id', $card->id)
                ->get();
            foreach ($paid as $tx) {
                $amount = abs((float) $tx->net_amount ?: (float) $tx->amount);
                $this->walletFlow->record(
                    $owner,
                    $this->walletFlow->walletFor($owner, (string) $tx->currency),
                    (string) $tx->type,
                    'credit',
                    $amount,
                    min((float) $tx->fee, $amount),
                    $amount,
                    'Card order returned',
                    ['reversal_for' => $tx->tx_ref, 'card_id' => $card->id],
                    idempotencyKey: 'refund:'.$tx->tx_ref,
                );
            }
            $card->update(['status' => 'failed', 'balance' => 0, 'meta' => array_merge((array) $card->meta, ['provider_status' => 'failed', 'failed_at' => now()->toIso8601String()])]);
        });

        $this->notifyCardEvent($owner, $card->fresh() ?? $card, 'Your card couldn’t be made', 'The card partner couldn’t issue it. Everything you paid for it is back in your wallet.', 'virtual_card_failed');
    }

    /** A top-up Strowallet reports as failed: once its history agrees, the customer is paid back. */
    private function settleFailedTopUp(VirtualCard $card, string $reference, StrowalletVirtualCardService $strowallet): void
    {
        if ($reference === '') {
            return;
        }
        $row = VirtualCardTransaction::query()
            ->where('virtual_card_id', $card->id)
            ->where('provider_ref', $reference)
            ->where('type', 'top_up')
            ->first();
        if (! $row instanceof VirtualCardTransaction || $row->status === 'failed') {
            return;
        }

        // Believed only if Strowallet's own history doesn't show this top-up as done.
        try {
            $history = $this->normalizeProviderTransactions($strowallet->fetchCardTransactions((string) $card->provider_card_id));
        } catch (RuntimeException) {
            return; // Try again on the next notice or sync; never refund on an unread history.
        }
        // Paid back only when its own entry says it failed: one not listed yet may still go through.
        $entry = collect($history)->first(fn (array $item): bool => $item['provider_ref'] === $reference || $item['transaction_id'] === $reference);
        if ($entry === null || ! $this->isFailed((string) $entry['status'])) {
            return;
        }

        $owner = $card->user()->first();
        if ($owner instanceof User && $row->status === 'pending') {
            $this->refundHeldTopUp($owner, $card, $row);

            return;
        }
        $paid = Transaction::query()->where('tx_ref', (string) $row->transaction_id)->first();
        if (! $owner instanceof User || ! $paid instanceof Transaction) {
            return;
        }

        DB::transaction(function () use ($card, $row, $paid, $owner): void {
            $amount = abs((float) $paid->net_amount ?: (float) $paid->amount);
            $source = strtoupper((string) data_get($paid->meta, 'source_currency', $paid->currency));
            if ($source === 'USDT') {
                $this->moveDollarFloatBackToUsdt($owner, (float) $row->amount, (string) $paid->tx_ref);
            }
            $this->walletFlow->record(
                $owner,
                $this->walletFlow->walletFor($owner, (string) $paid->currency),
                'virtual_card_fund',
                'credit',
                $amount,
                min((float) $paid->fee, $amount),
                $amount,
                'Card top-up returned',
                ['reversal_for' => $paid->tx_ref, 'card_id' => $card->id],
                idempotencyKey: 'refund:'.$paid->tx_ref,
            );
            $row->update(['status' => 'failed']);
            $card->refresh();
            $card->update(['balance' => round(max((float) $card->balance - (float) $row->amount, 0), 2)]);
        });

        $this->notifyCardEvent($owner, $card->fresh() ?? $card, 'Card top-up didn’t go through', 'The card partner couldn’t load it. The amount and fee are back in your wallet.', 'virtual_card_topup_failed');
    }

    /**
     * The card partner closed a card itself, and kept what was on it: that is paid to the customer.
     * The webhook is unsigned, so the card partner is asked first.
     */
    private function markCardClosedByProvider(VirtualCard $card, StrowalletVirtualCardService $strowallet): void
    {
        if (in_array(strtolower((string) $card->status), ['canceled', 'cancelled'], true)) {
            return;
        }
        try {
            $payload = $strowallet->fetchCardDetails((string) $card->provider_card_id);
            $details = $this->extractCardDetailsPayload($payload);
            $status = strtolower($this->extractProviderStatus($payload, '', $details));
            $providerBalance = $this->extractProviderBalance($payload, $details);
        } catch (RuntimeException $exception) {
            if (! str_contains($exception->getMessage(), 'HTTP 404')) {
                return; // Asked again on the next notice.
            }
            $status = 'terminated';
            $providerBalance = null;
        }
        if (! preg_match('/terminat|closed|cancel|delet/', $status)) {
            return;
        }
        $owner = $card->user()->first();
        if (! $owner instanceof User) {
            return;
        }

        $returned = 0.0;
        DB::transaction(function () use ($card, $owner, $providerBalance, &$returned): void {
            $locked = VirtualCard::query()->whereKey($card->id)->lockForUpdate()->first();
            if (! $locked instanceof VirtualCard || in_array(strtolower((string) $locked->status), ['canceled', 'cancelled'], true)) {
                return;
            }
            $returned = round(max($providerBalance !== null && $providerBalance > 0 ? $providerBalance : (float) $locked->balance, 0), 2);
            if ($returned > 0) {
                $this->walletFlow->record(
                    $owner,
                    $this->walletFlow->walletFor($owner, 'USD'),
                    'virtual_card_withdraw',
                    'credit',
                    $returned,
                    0,
                    $returned,
                    'Balance of a card closed by the card partner',
                    ['card_id' => $locked->id, 'provider_card_id' => $locked->provider_card_id],
                    idempotencyKey: 'card-closed-by-provider:'.$locked->id,
                );
            }
            $locked->update([
                'status' => 'canceled',
                'canceled_at' => now(),
                'balance' => 0,
                'meta' => array_merge((array) $locked->meta, ['provider_status' => 'terminated', 'terminated_by_provider_at' => now()->toIso8601String(), 'balance_returned' => $returned]),
            ]);
        });

        $this->notifyCardEvent($owner, $card->fresh() ?? $card, 'Your card was closed',
            $returned > 0
                ? sprintf('Our card partner closed this card. The %.2f USD on it is back in your wallet.', $returned)
                : 'Our card partner closed this card.',
            'virtual_card_closed_by_provider');
    }

    /** Freezes a card at the card partner once a cap the customer set is passed; false if it couldn't. */
    private function freezeForCap(VirtualCard $card, StrowalletVirtualCardService $strowallet): bool
    {
        if ((bool) data_get($card->controls, 'freeze_card') || $card->status === 'frozen') {
            return false;
        }
        try {
            $strowallet->setFreezeStatus((string) $card->provider_card_id, true);
        } catch (RuntimeException) {
            return false;
        }
        $card->update([
            'status' => 'frozen',
            'controls' => array_merge((array) $card->controls, ['freeze_card' => true]),
            'meta' => array_merge((array) $card->meta, ['frozen_for_cap_at' => now()->toIso8601String()]),
        ]);

        return true;
    }

    /** A card being closed whose balance didn't come back: open again (frozen), so no money is hidden. */
    private function reopenIfClosing(VirtualCard $card, VirtualCardTransaction $row): void
    {
        if (! data_get($row->meta, 'closing') || ! in_array(strtolower((string) $card->status), ['canceled', 'cancelled'], true)) {
            return;
        }
        $card->update([
            'status' => 'frozen',
            'canceled_at' => null,
            'controls' => array_merge((array) $card->controls, ['freeze_card' => true]),
            'meta' => array_merge((array) $card->meta, ['reopened_at' => now()->toIso8601String()]),
        ]);
        if ($owner = $card->user()->first()) {
            $this->notifyCardEvent($owner, $card->fresh() ?? $card, 'Your card is still open',
                'We couldn’t move its balance back to your wallet, so the card stays open (frozen). Try closing it again.',
                'virtual_card_close_failed');
        }
    }

    private function moveDollarFloatBackToUsdt(User $user, float $amount, string $reference): void
    {
        $usdt = Money::of(number_format($amount, 2, '.', ''), 'USDT');
        $usd = Money::of(number_format($amount, 2, '.', ''), 'USD');
        $ledger = app(LedgerService::class);
        $ledger->post(
            'card_fund_fx_reversal',
            [
                Leg::debit($ledger->system(LedgerService::PURPOSE_CARD_FLOAT, 'USD'), $usd),
                Leg::credit($ledger->system(LedgerService::PURPOSE_FX_POSITION, 'USD'), $usd),
                Leg::debit($ledger->system(LedgerService::PURPOSE_FX_POSITION, 'USDT'), $usdt),
                Leg::credit($ledger->system(LedgerService::PURPOSE_CARD_FLOAT, 'USDT'), $usdt),
            ],
            $user,
            'card-fund-fx-reversal:'.$reference,
            'Failed card top-up from USDT, returned as USDT',
            ['transaction' => $reference],
        );
    }

    /** ZiiroPay live: a withdrawal is only a request until ZiiroPay confirms it. */
    private function withdrawalsSettleLater(StrowalletVirtualCardService $strowallet): bool
    {
        return strtolower((string) config('services.cards.provider', 'ziiropay')) === 'ziiropay'
            && ! in_array(strtolower((string) config('services.ziiropay.mode', 'live')), ['sandbox', 'test'], true);
    }

    /**
     * A withdrawal asked of ZiiroPay: shown on the card as pending, and nothing in the wallet yet.
     *
     * @param  array<string, mixed>  $providerPayload
     */
    private function startPendingWithdrawal(User $user, VirtualCard $card, float $amount, array $providerPayload, ?string $note, bool $closing = false): VirtualCardTransaction
    {
        $reference = $this->extractProviderReference($providerPayload);

        return VirtualCardTransaction::create([
            'virtual_card_id' => $card->id,
            'user_id' => $user->id,
            'transaction_id' => 'pending-withdraw-'.($reference !== '' ? $reference.'-' : '').Str::lower(Str::random(8)),
            'provider_ref' => $reference,
            'type' => 'withdraw',
            'direction' => 'debit',
            'amount' => $amount,
            'currency' => strtoupper((string) $card->currency),
            'merchant' => 'Card Withdrawal',
            'note' => $note,
            'status' => 'pending',
            'meta' => array_filter(['provider_payload' => $this->providerSnapshot($providerPayload), 'closing' => $closing ?: null]),
            'posted_at' => now(),
        ]);
    }

    /**
     * Pays the wallet for withdrawals ZiiroPay has finished: confirmed by its own card history,
     * for what it actually returned (its fee taken), once each.
     *
     * @param  array<string, float|null>  $creditedByReference  what a webhook said was returned
     */
    public function settlePendingWithdrawals(VirtualCard $card, StrowalletVirtualCardService $strowallet, array $creditedByReference = []): void
    {
        $pending = VirtualCardTransaction::query()
            ->where('virtual_card_id', $card->id)
            ->where('type', 'withdraw')
            ->where('status', 'pending')
            // Ours, not a row copied in from the card partner's history.
            ->whereNull('meta->provider_row')
            ->get();
        if ($pending->isEmpty()) {
            return;
        }
        try {
            $history = $this->normalizeProviderTransactions($strowallet->fetchCardTransactions((string) $card->provider_card_id));
        } catch (RuntimeException) {
            return; // Settled on the next notice or sync.
        }
        $owner = $card->user()->first();
        if (! $owner instanceof User) {
            return;
        }

        foreach ($pending as $row) {
            if (trim((string) $row->provider_ref) === '') {
                // Asked while the card partner wasn't answering: find the withdrawal it became.
                $entry = $this->claimHistoryEntry($card, $row, $history);
                if ($entry === null) {
                    $this->reviewIfStale($row);

                    continue;
                }
                $row->update(['provider_ref' => $entry['provider_ref']]);
                $row->refresh();
                $this->dropHistoryCopies($card, $entry);
            }
            $done = collect($history)->first(fn (array $entry): bool => ($entry['provider_ref'] === $row->provider_ref || $entry['transaction_id'] === $row->provider_ref)
                && in_array($entry['status'], ['success', 'successful', 'completed', 'complete'], true));
            $failed = collect($history)->first(fn (array $entry): bool => ($entry['provider_ref'] === $row->provider_ref || $entry['transaction_id'] === $row->provider_ref)
                && in_array($entry['status'], ['failed', 'declined', 'reversed'], true));
            if ($failed !== null) {
                $row->update(['status' => 'failed']);
                $this->reopenIfClosing($card, $row);

                continue;
            }
            if ($done === null) {
                continue;
            }
            $fee = (float) data_get($done, 'raw.fee', 0);
            // The webhook is unsigned: what it says arrived is believed only up to what was taken.
            $credited = round(min(max((float) ($creditedByReference[(string) $row->provider_ref] ?? ((float) $row->amount - $fee)), 0), (float) $row->amount), 2);

            DB::transaction(function () use ($owner, $card, $row, $credited): void {
                $locked = VirtualCardTransaction::query()->whereKey($row->id)->lockForUpdate()->first();
                if (! $locked instanceof VirtualCardTransaction || $locked->status !== 'pending') {
                    return;
                }
                $tx = $credited > 0 ? $this->walletFlow->record(
                    $owner,
                    $this->walletFlow->walletFor($owner, 'USD'),
                    'virtual_card_withdraw',
                    'credit',
                    $credited,
                    0,
                    $credited,
                    $locked->note ?: 'Virtual card withdrawal',
                    ['card_id' => $card->id, 'provider_card_id' => $card->provider_card_id, 'provider_reference' => $locked->provider_ref],
                    idempotencyKey: 'card-withdraw:'.$locked->id,
                ) : null;
                $locked->update([
                    'status' => 'completed',
                    'transaction_id' => $tx instanceof Transaction ? $tx->tx_ref : $locked->transaction_id,
                    'meta' => array_merge((array) $locked->meta, ['credited' => $credited, 'provider_fee' => round((float) $locked->amount - $credited, 2)]),
                ]);
            });
        }
    }

    /**
     * Top-ups the card partner didn't answer: loaded once its history shows them, for good.
     */
    public function settlePendingTopUps(VirtualCard $card, StrowalletVirtualCardService $strowallet): void
    {
        $pending = VirtualCardTransaction::query()
            ->where('virtual_card_id', $card->id)
            ->where('type', 'top_up')
            ->where('status', 'pending')
            // Ours, not a row copied in from the card partner's history.
            ->whereNull('meta->provider_row')
            ->get();
        if ($pending->isEmpty()) {
            return;
        }
        try {
            $history = $this->normalizeProviderTransactions($strowallet->fetchCardTransactions((string) $card->provider_card_id));
        } catch (RuntimeException) {
            return; // Tried again on the next sync.
        }
        $owner = $card->user()->first();
        if (! $owner instanceof User) {
            return;
        }

        foreach ($pending as $row) {
            $reference = trim((string) $row->provider_ref);
            if ($reference !== '') {
                // Asked and answered "pending": its own entry says how it ended.
                $entry = collect($history)->first(fn (array $item): bool => $item['provider_ref'] === $reference || $item['transaction_id'] === $reference);
                if ($entry === null || ! $this->isFinished($entry['status'])) {
                    $this->reviewIfStale($row);

                    continue;
                }
                if ($this->isFailed($entry['status'])) {
                    $this->refundHeldTopUp($owner, $card, $row);

                    continue;
                }
            } else {
                // Asked while the card partner wasn't answering: find the top-up it became.
                $entry = $this->claimHistoryEntry($card, $row, $history);
                if ($entry === null) {
                    $this->reviewIfStale($row);

                    continue;
                }
            }
            $this->completeHeldTopUp($owner, $card, $row, (string) $entry['provider_ref']);
            $this->dropHistoryCopies($card, $entry);
        }
    }

    /** @param  array<string, mixed>  $payload */
    private function answerIsPending(array $payload): bool
    {
        $status = strtolower((string) (data_get($payload, 'response.status') ?? data_get($payload, 'data.status') ?? data_get($payload, 'status') ?? ''));

        return in_array($status, ['pending', 'processing', 'queued', 'in_progress'], true);
    }

    private function isFailed(string $status): bool
    {
        return in_array(strtolower($status), ['failed', 'declined', 'reversed', 'rejected', 'cancelled', 'canceled'], true);
    }

    private function isFinished(string $status): bool
    {
        return $this->isFailed($status) || in_array(strtolower($status), ['success', 'successful', 'completed', 'complete'], true);
    }

    /** A top-up that never reached the card: the amount and its fee back to the wallet, once. */
    private function refundHeldTopUp(User $owner, VirtualCard $card, VirtualCardTransaction $row): void
    {
        $paid = Transaction::query()->where('tx_ref', (string) $row->transaction_id)->first();
        if (! $paid instanceof Transaction) {
            throw new RuntimeException('The wallet payment for this top-up was not found.');
        }
        $refunded = DB::transaction(function () use ($owner, $row, $paid): bool {
            $locked = VirtualCardTransaction::query()->whereKey($row->id)->lockForUpdate()->first();
            if (! $locked instanceof VirtualCardTransaction || ! in_array($locked->status, ['pending', 'review'], true)) {
                return false;
            }
            $amount = abs((float) $paid->net_amount ?: (float) $paid->amount);
            $this->walletFlow->record(
                $owner,
                $this->walletFlow->walletFor($owner, (string) $paid->currency),
                'virtual_card_fund',
                'credit',
                $amount,
                min((float) $paid->fee, $amount),
                $amount,
                'Card top-up returned',
                ['reversal_for' => $paid->tx_ref, 'card_id' => $row->virtual_card_id],
                idempotencyKey: 'refund:'.$paid->tx_ref,
            );
            $locked->update(['status' => 'failed']);

            return true;
        });
        if ($refunded) {
            $this->notifyCardEvent($owner, $card, 'Card top-up didn’t go through', 'The card partner couldn’t load it. The amount and fee are back in your wallet.', 'virtual_card_topup_failed');
        }
    }

    /** A held top-up that did reach the card: counted on it, once. */
    private function completeHeldTopUp(User $owner, VirtualCard $card, VirtualCardTransaction $row, string $providerRef): void
    {
        DB::transaction(function () use ($owner, $card, $row, $providerRef): void {
            $locked = VirtualCardTransaction::query()->whereKey($row->id)->lockForUpdate()->first();
            if (! $locked instanceof VirtualCardTransaction || ! in_array($locked->status, ['pending', 'review'], true)) {
                return;
            }
            if (strtoupper((string) data_get($locked->meta, 'source_currency', 'USD')) === 'USDT') {
                $this->moveUsdtFloatToDollars($owner, (float) $locked->amount, (string) $locked->transaction_id);
            }
            $locked->update(['status' => 'completed', 'provider_ref' => $providerRef]);
            $card->refresh();
            $card->update(['balance' => round((float) $card->balance + (float) $locked->amount, 2)]);
        });
    }

    /**
     * A person's answer on a top-up or withdrawal the card partner never confirmed, after checking
     * the ZiiroPay dashboard: it happened (the card was loaded, or the money left it), or it didn't.
     */
    public function resolveHeld(VirtualCardTransaction $row, bool $happened, ?float $credited = null, string $providerRef = ''): VirtualCardTransaction
    {
        if (! in_array($row->status, ['pending', 'review'], true) || ! in_array($row->type, ['top_up', 'withdraw'], true)
            || data_get($row->meta, 'provider_row') !== null) {
            throw new RuntimeException("Card transaction {$row->id} is {$row->status}; only a held top-up or withdrawal can be settled here.");
        }
        $card = VirtualCard::query()->findOrFail($row->virtual_card_id);
        $owner = User::query()->findOrFail($row->user_id);
        $providerRef = $providerRef !== '' ? $providerRef : 'manual-'.$row->id;

        if ($row->type === 'top_up' && $happened) {
            $this->completeHeldTopUp($owner, $card, $row, $providerRef);
            $this->notifyCardEvent($owner, $card, 'Card top-up done', sprintf('%.2f %s is on your card.', (float) $row->amount, $row->currency), 'virtual_card_topup_confirmed');
        } elseif ($row->type === 'top_up') {
            $this->refundHeldTopUp($owner, $card, $row);
        } elseif ($happened) {
            $amount = round($credited ?? (float) $row->amount, 2);
            if ($amount <= 0 || $amount > (float) $row->amount) {
                throw new RuntimeException('What reached the wallet must be more than 0 and no more than the withdrawal.');
            }
            DB::transaction(function () use ($owner, $card, $row, $amount, $providerRef): void {
                $tx = $this->walletFlow->record(
                    $owner,
                    $this->walletFlow->walletFor($owner, 'USD'),
                    'virtual_card_withdraw',
                    'credit',
                    $amount,
                    0,
                    $amount,
                    $row->note ?: 'Virtual card withdrawal',
                    ['card_id' => $card->id, 'provider_card_id' => $card->provider_card_id, 'provider_reference' => $providerRef],
                    idempotencyKey: 'card-withdraw:'.$row->id,
                );
                $row->update([
                    'status' => 'completed',
                    'provider_ref' => $providerRef,
                    'transaction_id' => $tx->tx_ref,
                    'meta' => array_merge((array) $row->meta, ['credited' => $amount, 'provider_fee' => round((float) $row->amount - $amount, 2)]),
                ]);
            });
            $this->notifyCardEvent($owner, $card, 'Card withdrawal done', sprintf('%.2f USD is in your wallet.', $amount), 'virtual_card_withdraw_confirmed');
        } else {
            $row->update(['status' => 'failed']);
            $this->notifyCardEvent($owner, $card, 'Card withdrawal didn’t go through', 'Nothing left your card. Try the withdrawal again.', 'virtual_card_withdraw_failed');
            $this->reopenIfClosing($card, $row);
        }

        return $row->fresh() ?? $row;
    }

    /**
     * Whether a history entry is one of our own top-ups or withdrawals, by the card partner's
     * reference.
     *
     * @param  array<string, mixed>  $entry
     */
    private function isOwnMovement(VirtualCard $card, array $entry): bool
    {
        $refs = array_values(array_filter([(string) $entry['provider_ref'], (string) $entry['transaction_id']]));

        return $refs !== [] && VirtualCardTransaction::query()
            ->where('virtual_card_id', $card->id)
            ->whereIn('type', ['top_up', 'withdraw'])
            ->whereNull('meta->provider_row')
            ->whereIn('provider_ref', $refs)
            ->exists();
    }

    /**
     * Copies of a history entry made before it was known to be ours.
     *
     * @param  array<string, mixed>  $entry
     */
    private function dropHistoryCopies(VirtualCard $card, array $entry): void
    {
        VirtualCardTransaction::query()
            ->where('virtual_card_id', $card->id)
            ->whereNotNull('meta->provider_row')
            ->where('transaction_id', (string) $entry['transaction_id'])
            ->delete();
    }

    /**
     * A top-up or withdrawal the card partner didn't answer: kept as pending, paid for (a top-up)
     * or not yet paid out (a withdrawal), until the card's history shows what happened.
     *
     * @param  array<string, mixed>  $meta
     */
    private function holdUnconfirmed(User $user, VirtualCard $card, string $type, float $amount, ?string $walletReference, ?string $note, array $meta = []): VirtualCardTransaction
    {
        Log::warning('Card partner unreachable; '.$type.' held until the card history confirms it.', [
            'card_id' => $card->id, 'amount' => $amount,
        ]);

        return VirtualCardTransaction::create([
            'virtual_card_id' => $card->id,
            'user_id' => $user->id,
            'transaction_id' => $walletReference ?? 'unconfirmed-'.$type.'-'.Str::lower(Str::random(16)),
            'provider_ref' => '',
            'type' => $type,
            'direction' => $type === 'top_up' ? 'credit' : 'debit',
            'amount' => $amount,
            'currency' => strtoupper((string) $card->currency),
            'merchant' => $type === 'top_up' ? 'Wallet Top-up' : 'Card Withdrawal',
            'note' => $note,
            'status' => 'pending',
            'meta' => ['unconfirmed' => true, 'wallet_reference' => $walletReference] + $meta,
            'posted_at' => now(),
        ]);
    }

    /**
     * The one entry in the card partner's history a held request became: done, the same amount,
     * the same way (onto or off the card), not before it was asked, and not already another's.
     *
     * @param  array<int, array<string, mixed>>  $history
     * @return array<string, mixed>|null
     */
    private function claimHistoryEntry(VirtualCard $card, VirtualCardTransaction $row, array $history): ?array
    {
        $since = $row->created_at?->copy()->subMinutes(5);
        foreach ($history as $entry) {
            if (! in_array($entry['status'], ['success', 'successful', 'completed', 'complete'], true)
                || abs((float) $entry['amount'] - (float) $row->amount) > 0.009) {
                continue;
            }
            $text = strtolower($entry['type'].' '.$entry['merchant'].' '.$entry['note'].' '.$entry['provider_ref']);
            $onto = (bool) preg_match('/fund|top.?up|load|deposit|credit/', $text) && ! str_contains($text, 'withdraw');
            $off = (bool) preg_match('/withdraw|unload|card_wd/', $text);
            if ($row->type === 'top_up' ? ! $onto : ! $off) {
                continue;
            }
            if ($since !== null && trim((string) $entry['posted_at']) !== '') {
                try {
                    if (Carbon::parse((string) $entry['posted_at'])->lt($since)) {
                        continue;
                    }
                } catch (\Throwable) {
                    // An unreadable date doesn't rule the entry out.
                }
            }
            $claimed = VirtualCardTransaction::query()
                ->where('virtual_card_id', $card->id)
                ->whereKeyNot($row->id)
                ->whereIn('type', ['top_up', 'withdraw'])
                ->whereNull('meta->provider_row')
                ->whereIn('provider_ref', array_values(array_filter([(string) $entry['provider_ref'], (string) $entry['transaction_id']])))
                ->exists();
            if (! $claimed) {
                return $entry;
            }
        }

        return null;
    }

    /** Still unmatched after two hours: a person looks, rather than anyone guessing. */
    private function reviewIfStale(VirtualCardTransaction $row): void
    {
        // Unanswered requests get two hours; ones the card partner said were pending, a day.
        $hours = data_get($row->meta, 'unconfirmed') ? 2 : 24;
        if ($row->created_at === null || $row->created_at->gt(now()->subHours($hours))) {
            return;
        }
        $row->update(['status' => 'review', 'meta' => array_merge((array) $row->meta, ['review_since' => now()->toIso8601String()])]);
        Log::critical('Card '.$row->type.' still unconfirmed after '.$hours.' hours: check it in the ZiiroPay dashboard.', [
            'card_transaction_id' => $row->id, 'card_id' => $row->virtual_card_id, 'user_id' => $row->user_id, 'amount' => (float) $row->amount,
        ]);
    }

    /** Strowallet's funding fee on a card top-up, passed on to the customer. */
    public static function cardFundFee(float $amount): float
    {
        if ($amount <= 0) {
            return 0.0;
        }

        return round(
            (float) config('services.strowallet.card_fund_fee_fixed', 1.90)
            + $amount * (float) config('services.strowallet.card_fund_fee_percent', 2.0) / 100,
            2,
        );
    }

    private function moveUsdtFloatToDollars(User $user, float $amount, string $reference): void
    {
        $usdt = Money::of(number_format($amount, 2, '.', ''), 'USDT');
        $usd = Money::of(number_format($amount, 2, '.', ''), 'USD');
        $ledger = app(LedgerService::class);
        $ledger->post(
            'card_fund_fx',
            [
                Leg::debit($ledger->system(LedgerService::PURPOSE_CARD_FLOAT, 'USDT'), $usdt),
                Leg::credit($ledger->system(LedgerService::PURPOSE_FX_POSITION, 'USDT'), $usdt),
                Leg::debit($ledger->system(LedgerService::PURPOSE_FX_POSITION, 'USD'), $usd),
                Leg::credit($ledger->system(LedgerService::PURPOSE_CARD_FLOAT, 'USD'), $usd),
            ],
            $user,
            'card-fund-fx:'.$reference,
            'Card top-up from USDT, loaded as dollars',
            ['transaction' => $reference],
        );
    }

    public function withdraw(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:180'],
        ]);

        $user = $request->user();
        $card = $this->findUserCard($request, $id);
        if (in_array(strtolower($card->status), ['canceled', 'cancelled'], true)) {
            throw ValidationException::withMessages([
                'card' => ['Canceled card cannot be used for withdrawal.'],
            ]);
        }
        TransactionPin::verify($user, (string) $validated['pin']);

        $amount = round((float) $validated['amount'], 2);
        $providerCardId = trim((string) $card->provider_card_id);
        if ($providerCardId === '') {
            throw ValidationException::withMessages([
                'card' => ['Provider card reference is missing.'],
            ]);
        }

        $this->syncCardFromProviderIfNeeded($card, $strowallet, force: true, withTransactions: false);
        $onItsWay = (float) VirtualCardTransaction::query()
            ->where('virtual_card_id', $card->id)
            ->where('type', 'withdraw')
            ->whereIn('status', ['pending', 'review'])
            ->whereNull('meta->provider_row')
            ->sum('amount');
        if ((float) $card->balance - $onItsWay < $amount) {
            throw ValidationException::withMessages([
                'amount' => [$onItsWay > 0
                    ? sprintf('Not enough on the card: %.2f USD is already on its way to your wallet.', $onItsWay)
                    : 'Insufficient card balance.'],
            ]);
        }

        try {
            $providerPayload = $strowallet->withdrawFromCard($providerCardId, $amount);
        } catch (CardProviderUnreachable) {
            // Maybe taken off the card, maybe not: nothing is paid until the card's history says.
            $row = $this->holdUnconfirmed($user, $card, 'withdraw', $amount, null, $validated['note'] ?? null);

            return response()->json([
                'message' => 'We’re confirming this withdrawal with our card partner. Your money reaches your wallet as soon as it’s confirmed.',
                'card' => $this->transformCard($card->fresh() ?? $card),
                'transaction' => $this->mapTransactionRow($row->fresh(['card'])),
                'pending' => true,
            ], 202);
        } catch (RuntimeException $exception) {
            throw ValidationException::withMessages([
                'card' => [$this->customerMessage($exception)],
            ]);
        }

        if ($this->withdrawalsSettleLater($strowallet)) {
            $row = $this->startPendingWithdrawal($user, $card, $amount, $providerPayload, $validated['note'] ?? null);

            return response()->json([
                'message' => 'Your money is on its way back to your wallet. It usually takes a few minutes.',
                'card' => $this->transformCard($card->fresh() ?? $card),
                'transaction' => $this->mapTransactionRow($row->fresh(['card'])),
                'new_balance' => (float) ($this->walletFlow->walletFor($user, 'USD')->fresh()->balance ?? 0),
                'pending' => true,
            ]);
        }

        [, $row] = $this->creditCardWithdrawal($user, $card, $amount, $providerPayload, $validated['note'] ?? null);
        $wallet = $this->walletFlow->walletFor($user, 'USD');

        return response()->json([
            'message' => 'Card withdrawal completed successfully.',
            'card' => $this->transformCard($card->fresh() ?? $card),
            'transaction' => $this->mapTransactionRow($row->fresh(['card'])),
            'new_balance' => (float) ($wallet->fresh()->balance ?? 0),
        ]);
    }

    /**
     * Money taken off a card lands in the USD wallet, and the card and its history say so.
     *
     * @param  array<string, mixed>  $providerPayload
     * @return array{0: Transaction, 1: VirtualCardTransaction}
     */
    private function creditCardWithdrawal(User $user, VirtualCard $card, float $amount, array $providerPayload, ?string $note): array
    {
        $providerCardId = trim((string) $card->provider_card_id);
        $providerNewBalance = $this->extractProviderBalance($providerPayload);
        $providerStatus = $this->normalizeSandboxCardStatus(
            $this->extractProviderStatus(
                $providerPayload,
                (string) data_get($card->meta, 'provider_status', $card->status),
            ),
        );
        $providerReference = $this->extractProviderReference($providerPayload);

        $wallet = $this->walletFlow->walletFor($user, 'USD');
        $tx = null;
        $row = null;
        DB::transaction(function () use (
            $user,
            $wallet,
            $card,
            $amount,
            $note,
            $providerCardId,
            $providerNewBalance,
            $providerStatus,
            $providerReference,
            $providerPayload,
            &$tx,
            &$row
        ): void {
            $tx = $this->walletFlow->record(
                $user,
                $wallet,
                'virtual_card_withdraw',
                'credit',
                $amount,
                0,
                $amount,
                $note ?? 'Virtual card withdrawal',
                [
                    'card_id' => $card->id,
                    'provider_card_id' => $providerCardId,
                ],
            );

            $card->refresh();
            $card->update([
                'balance' => $providerNewBalance !== null
                    ? round(max($providerNewBalance, 0), 2)
                    : round(max((float) $card->balance - $amount, 0), 2),
                'status' => $providerStatus,
                'meta' => array_merge((array) $card->meta, [
                    'provider_status' => $providerStatus,
                    'provider_withdraw_reference' => $providerReference,
                    'provider_withdraw_last_payload' => $this->providerSnapshot($providerPayload),
                    'provider_withdraw_last_at' => now()->toIso8601String(),
                ]),
            ]);

            $row = VirtualCardTransaction::create([
                'virtual_card_id' => $card->id,
                'user_id' => $user->id,
                'transaction_id' => $tx->tx_ref,
                'provider_ref' => $providerReference,
                'type' => 'withdraw',
                'direction' => 'debit',
                'amount' => $amount,
                'currency' => strtoupper((string) $card->currency),
                'merchant' => 'Card Withdrawal',
                'note' => $note,
                'status' => 'completed',
                'meta' => [
                    'wallet_reference' => $tx->tx_ref,
                    'provider_payload' => $this->providerSnapshot($providerPayload),
                ],
                'posted_at' => now(),
            ]);
        });

        if (! $tx instanceof Transaction || ! $row instanceof VirtualCardTransaction) {
            throw new RuntimeException('Card withdrawal transaction could not be saved.');
        }

        return [$tx, $row];
    }

    public function upgradeLimit(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $validated = $request->validate([
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $card = $this->findUserCard($request, $id);
        if (in_array(strtolower($card->status), ['canceled', 'cancelled'], true)) {
            throw ValidationException::withMessages([
                'card' => ['Canceled card cannot be upgraded.'],
            ]);
        }

        TransactionPin::verify($user, (string) $validated['pin']);

        $providerCardId = trim((string) $card->provider_card_id);
        if ($providerCardId === '') {
            throw ValidationException::withMessages([
                'card' => ['Provider card reference is missing.'],
            ]);
        }

        $upgradeProfile = $this->buildUpgradeLimitProfile($user, $card);

        try {
            $providerPayload = $strowallet->upgradeCardLimit($providerCardId, $upgradeProfile);
        } catch (RuntimeException $exception) {
            throw ValidationException::withMessages([
                'card' => [$this->customerMessage($exception)],
            ]);
        }

        $providerStatus = $this->normalizeSandboxCardStatus(
            $this->extractProviderStatus(
                $providerPayload,
                (string) data_get($card->meta, 'provider_status', $card->status),
            ),
        );

        $card->update([
            'status' => $providerStatus,
            'meta' => array_merge((array) $card->meta, [
                'provider_status' => $providerStatus,
                'provider_card_user_id' => $upgradeProfile['cardUserId'] ?? data_get($card->meta, 'provider_card_user_id'),
                'provider_upgrade_limit_reference' => $this->extractProviderReference($providerPayload),
                'provider_upgrade_limit_last_payload' => $this->providerSnapshot($providerPayload),
                'provider_upgrade_limit_last_at' => now()->toIso8601String(),
            ]),
        ]);

        $this->notifyCardEvent(
            $user,
            $card->fresh() ?? $card,
            'Card limit upgrade submitted',
            'Your virtual card limit upgrade request has been submitted successfully.',
            'virtual_card_limit_upgraded',
        );

        return response()->json([
            'message' => trim((string) (data_get($providerPayload, 'message') ?: 'Card limit upgrade request submitted successfully.')),
            'card' => $this->transformCard($card->fresh() ?? $card),
        ]);
    }

    public function cancel(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        // Closing can't be undone and moves the card's money, so it takes the PIN like a withdrawal.
        $validated = $request->validate([
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);
        $card = $this->findUserCard($request, $id);
        TransactionPin::verify($request->user(), (string) $validated['pin']);

        if (! in_array(strtolower($card->status), ['canceled', 'cancelled'], true)) {
            $providerCardId = trim((string) $card->provider_card_id);
            if ($providerCardId !== '') {
                // What's left on the card comes back to the wallet first; a card that can't be
                // emptied stays open, so no money is ever stranded on a closed card.
                $this->syncCardFromProviderIfNeeded($card, $strowallet, force: true, withTransactions: false);
                $leftOnCard = round((float) $card->balance, 2);
                if ($leftOnCard > 0) {
                    try {
                        $withdrawPayload = $strowallet->withdrawFromCard($providerCardId, $leftOnCard);
                    } catch (CardProviderUnreachable) {
                        $this->holdUnconfirmed($request->user(), $card, 'withdraw', $leftOnCard, null, 'Balance returned when the card was closed');

                        throw ValidationException::withMessages([
                            'card' => ['We’re confirming the card’s balance with our card partner, so the card is still open. Try closing it again in a few minutes.'],
                        ]);
                    } catch (RuntimeException $exception) {
                        throw ValidationException::withMessages([
                            'card' => ['We couldn’t move the card’s balance back to your wallet, so the card is still open. Try again shortly.'],
                        ]);
                    }
                    if ($this->withdrawalsSettleLater($strowallet)) {
                        $this->startPendingWithdrawal($request->user(), $card, $leftOnCard, $withdrawPayload, 'Balance returned when the card was closed', closing: true);
                    } else {
                        $this->creditCardWithdrawal($request->user(), $card, $leftOnCard, $withdrawPayload, 'Balance returned when the card was closed');
                    }
                    $card->refresh();
                }

                try {
                    $providerPayload = $strowallet->terminateCard($providerCardId);
                    $meta = (array) $card->meta;
                    $meta['provider_cancel_payload'] = $this->providerSnapshot($providerPayload);
                    $meta['provider_status'] = $this->extractProviderStatus(
                        $providerPayload,
                        'canceled',
                    );
                    $card->meta = $meta;
                } catch (RuntimeException $exception) {
                    throw ValidationException::withMessages([
                        'card' => [$this->customerMessage($exception)],
                    ]);
                }
            }

            $card->status = 'canceled';
            $card->canceled_at = now();
            $card->controls = array_merge((array) $card->controls, ['freeze_card' => true]);
            $card->save();
        }

        $this->notifyCardEvent(
            $request->user(),
            $card->fresh() ?? $card,
            'Virtual card canceled',
            'Your virtual card was canceled successfully.',
            'virtual_card_canceled',
        );

        return response()->json([
            'message' => 'Card canceled successfully.',
            'card' => $this->transformCard($card->fresh() ?? $card),
        ]);
    }

    public function confidential(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $validated = $request->validate([
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        TransactionPin::verify($request->user(), (string) $validated['pin']);
        $card = $this->findUserCard($request, $id);
        $providerCardId = trim((string) $card->provider_card_id);
        if ($providerCardId === '') {
            throw ValidationException::withMessages([
                'card' => ['Provider card reference is missing.'],
            ]);
        }

        try {
            $detailsPayload = $strowallet->fetchCardDetails($providerCardId);
        } catch (RuntimeException $exception) {
            throw ValidationException::withMessages([
                'card' => [$this->customerMessage($exception)],
            ]);
        }

        $details = $this->extractCardDetailsPayload($detailsPayload);
        $digitsOnly = $this->sanitizeCardNumber((string) (
            data_get($details, 'card_number')
            ?: data_get($details, 'pan')
            ?: data_get($details, 'full_pan')
            ?: ''
        ));
        $last4 = $digitsOnly !== '' ? substr($digitsOnly, -4) : (string) ($card->last4 ?? '');
        $maskedPan = $digitsOnly !== '' ? $this->maskCardNumber($digitsOnly, $last4) : ('**** **** **** '.$last4);
        $formattedPan = $digitsOnly !== '' ? trim(chunk_split($digitsOnly, 4, ' ')) : null;
        $cvv = trim((string) (data_get($details, 'cvv2') ?: data_get($details, 'cvv') ?: '***'));
        $validThru = trim((string) (
            data_get($details, 'expiry')
            ?: data_get($details, 'valid_thru')
            ?: $card->valid_thru
            ?: '--/--'
        ));

        $updatedCard = $this->syncCardFromProviderDetails($card, $detailsPayload);

        return response()->json([
            'card' => [
                'card_number' => $formattedPan,
                'masked_pan' => $maskedPan,
                'last4' => $last4,
                'cvv' => $cvv,
                'valid_thru' => $validThru,
                'card_id' => $updatedCard->provider_card_id ?: (string) $updatedCard->id,
            ],
        ]);
    }

    public function refresh(
        Request $request,
        string $id,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $card = $this->findUserCard($request, $id);
        $syncTransactions = $request->boolean('sync_transactions', true);

        $synced = $this->syncCardFromProviderIfNeeded(
            $card,
            $strowallet,
            force: true,
            withTransactions: $syncTransactions,
        );

        return response()->json([
            'message' => $synced ? 'Card synced from provider.' : 'Card sync skipped.',
            'card' => $this->transformCard($card->fresh() ?? $card),
        ]);
    }

    public function transaction(
        Request $request,
        StrowalletVirtualCardService $strowallet,
    ): JsonResponse {
        $validated = $request->validate([
            'card_id' => ['nullable', 'string', 'max:160'],
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'direction' => ['nullable', 'in:debit,credit'],
            'status' => ['nullable', 'string', 'max:80'],
            'type' => ['nullable', 'string', 'max:80'],
            'search' => ['nullable', 'string', 'max:120'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'sort' => ['nullable', 'in:asc,desc'],
        ]);

        $card = null;
        if (! empty($validated['card_id'])) {
            $card = $this->findUserCard($request, (string) $validated['card_id']);
            $this->syncCardFromProviderIfNeeded($card, $strowallet, force: true, withTransactions: true);
        }

        $limit = (int) ($validated['limit'] ?? 50);
        $page = (int) ($validated['page'] ?? 1);
        $sort = (string) ($validated['sort'] ?? 'desc');

        $query = VirtualCardTransaction::query()
            ->where('user_id', $request->user()->id)
            ->with('card');

        if ($card instanceof VirtualCard) {
            $query->where('virtual_card_id', $card->id);
        }
        if (! empty($validated['direction'])) {
            $query->where('direction', strtolower((string) $validated['direction']));
        }
        if (! empty($validated['status'])) {
            $query->where('status', strtolower((string) $validated['status']));
        }
        if (! empty($validated['type'])) {
            $query->whereRaw('LOWER(type) = ?', [strtolower((string) $validated['type'])]);
        }
        if (! empty($validated['search'])) {
            $term = '%'.strtolower(trim((string) $validated['search'])).'%';
            $query->where(function ($builder) use ($term): void {
                $builder->whereRaw('LOWER(transaction_id) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(provider_ref) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(merchant) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(note) LIKE ?', [$term]);
            });
        }
        if (! empty($validated['from'])) {
            $query->where('posted_at', '>=', Carbon::parse((string) $validated['from'])->startOfDay());
        }
        if (! empty($validated['to'])) {
            $query->where('posted_at', '<=', Carbon::parse((string) $validated['to'])->endOfDay());
        }

        $rows = $query
            ->orderBy('posted_at', $sort)
            ->orderBy('id', $sort)
            ->paginate($limit, ['*'], 'page', $page);

        return response()->json([
            'transactions' => collect($rows->items())->map(fn (VirtualCardTransaction $row) => $this->mapTransactionRow($row))->values(),
            'pagination' => [
                'page' => $rows->currentPage(),
                'total_pages' => $rows->lastPage(),
                'total' => $rows->total(),
                'limit' => $rows->perPage(),
            ],
        ]);
    }

    public function transactionExport(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'card_id' => ['nullable', 'string', 'max:160'],
            'direction' => ['nullable', 'in:debit,credit'],
            'status' => ['nullable', 'string', 'max:80'],
            'type' => ['nullable', 'string', 'max:80'],
            'search' => ['nullable', 'string', 'max:120'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'sort' => ['nullable', 'in:asc,desc'],
            'format' => ['nullable', 'in:csv,json'],
        ]);

        $query = VirtualCardTransaction::query()
            ->where('user_id', $request->user()->id)
            ->with('card');

        if (! empty($validated['card_id'])) {
            $card = $this->findUserCard($request, (string) $validated['card_id']);
            $query->where('virtual_card_id', $card->id);
        }
        if (! empty($validated['direction'])) {
            $query->where('direction', strtolower((string) $validated['direction']));
        }
        if (! empty($validated['status'])) {
            $query->where('status', strtolower((string) $validated['status']));
        }
        if (! empty($validated['type'])) {
            $query->whereRaw('LOWER(type) = ?', [strtolower((string) $validated['type'])]);
        }
        if (! empty($validated['search'])) {
            $term = '%'.strtolower(trim((string) $validated['search'])).'%';
            $query->where(function ($builder) use ($term): void {
                $builder->whereRaw('LOWER(transaction_id) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(provider_ref) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(merchant) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(note) LIKE ?', [$term]);
            });
        }
        if (! empty($validated['from'])) {
            $query->where('posted_at', '>=', Carbon::parse((string) $validated['from'])->startOfDay());
        }
        if (! empty($validated['to'])) {
            $query->where('posted_at', '<=', Carbon::parse((string) $validated['to'])->endOfDay());
        }

        $sort = (string) ($validated['sort'] ?? 'desc');
        $rows = $query
            ->orderBy('posted_at', $sort)
            ->orderBy('id', $sort)
            ->limit(2000)
            ->get();

        $format = strtolower((string) ($validated['format'] ?? 'csv'));
        $filenameDate = now()->format('Ymd-His');

        if ($format === 'json') {
            $payload = [
                'generated_at' => now()->toIso8601String(),
                'count' => $rows->count(),
                'transactions' => $rows->map(fn (VirtualCardTransaction $row) => $this->mapTransactionRow($row))->values(),
            ];
            $content = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) ?: '{}';

            return response()->json([
                'filename' => "virtual-card-transactions-{$filenameDate}.json",
                'mime_type' => 'application/json',
                'content_base64' => base64_encode($content),
                'count' => $rows->count(),
            ]);
        }

        $lines = [
            'transaction_id,provider_ref,card_name,card_id,merchant,type,direction,amount,currency,status,posted_at,note',
        ];

        foreach ($rows as $row) {
            $lines[] = implode(',', [
                $this->csvValue((string) ($row->transaction_id ?: $row->id)),
                $this->csvValue((string) ($row->provider_ref ?: '')),
                $this->csvValue((string) ($row->card?->name ?: 'Virtual Card')),
                $this->csvValue((string) ($row->card?->provider_card_id ?: $row->virtual_card_id)),
                $this->csvValue((string) ($row->merchant ?: '')),
                $this->csvValue((string) $row->type),
                $this->csvValue((string) $row->direction),
                $this->csvValue(number_format((float) $row->amount, 2, '.', '')),
                $this->csvValue((string) $row->currency),
                $this->csvValue((string) $row->status),
                $this->csvValue(optional($row->posted_at)->toIso8601String() ?? optional($row->created_at)->toIso8601String() ?? ''),
                $this->csvValue((string) ($row->note ?: '')),
            ]);
        }

        $csv = implode("\n", $lines);

        return response()->json([
            'filename' => "virtual-card-transactions-{$filenameDate}.csv",
            'mime_type' => 'text/csv',
            'content_base64' => base64_encode($csv),
            'count' => $rows->count(),
        ]);
    }

    public function transactionDetails(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate([
            'card_id' => ['nullable', 'string', 'max:160'],
        ]);

        $query = VirtualCardTransaction::query()
            ->where('user_id', $request->user()->id)
            ->with('card');

        if (! empty($validated['card_id'])) {
            $card = $this->findUserCard($request, (string) $validated['card_id']);
            $query->where('virtual_card_id', $card->id);
        }

        $item = $query
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('transaction_id', $id)
                    ->orWhere('provider_ref', $id);
            })
            ->latest('id')
            ->first();

        if (! $item instanceof VirtualCardTransaction) {
            return response()->json([
                'message' => 'Virtual card transaction not found.',
            ], 404);
        }

        return response()->json([
            'transaction' => $this->mapTransactionRow($item),
        ]);
    }

    private function findUserCard(Request $request, string $id): VirtualCard
    {
        $lookup = trim($id);
        $card = $request->user()
            ->virtualCards()
            ->where(function ($builder) use ($lookup): void {
                $builder->where('id', $lookup)
                    ->orWhere('provider_card_id', $lookup);
            })
            ->latest('id')
            ->first();

        abort_unless($card instanceof VirtualCard, 404);

        return $card;
    }

    /**
     * @return array<string, string>
     */
    private function buildUpgradeLimitProfile(User $user, VirtualCard $card): array
    {
        $meta = is_array($card->meta) ? $card->meta : [];
        $bankMeta = [];
        $latestBankAccount = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->latest('id')
            ->first();
        if ($latestBankAccount instanceof UserBankAccount) {
            $bankMeta = is_array($latestBankAccount->meta) ? $latestBankAccount->meta : [];
        }

        [$firstName, $lastName] = $this->splitUserName($user);
        $addressLine = trim((string) ($user->address ?: ($bankMeta['address'] ?? '')));
        $city = trim((string) ($user->city ?: ($bankMeta['city'] ?? '')));
        $state = trim((string) ($user->state ?: ($bankMeta['state'] ?? '')));
        $postalCode = trim((string) ($user->zip ?: ($bankMeta['postal_code'] ?? $bankMeta['zip'] ?? '')));
        $country = strtoupper(trim((string) ($user->country_code ?: ($bankMeta['country_code'] ?? $bankMeta['country'] ?? ''))));
        $dateOfBirth = $this->resolveUpgradeLimitDateOfBirth($user, $bankMeta);

        $profile = [
            'customerId' => trim((string) (
                $card->provider_customer_id
                ?: ($meta['provider_customer_id'] ?? '')
                ?: data_get($meta, 'provider_details.customer_id')
                ?: data_get($meta, 'provider_payload_last.response.customer_id')
                ?: data_get($meta, 'provider_payload_last.data.customer_id')
            )),
            'cardUserId' => trim((string) (
                $meta['provider_card_user_id'] ?? ''
                ?: data_get($meta, 'provider_details.card_user_id')
                ?: data_get($meta, 'provider_payload_last.response.card_user_id')
                ?: data_get($meta, 'provider_payload_last.data.card_user_id')
            )),
            'firstName' => $firstName,
            'lastName' => $lastName,
            'dateOfBirth' => $dateOfBirth,
            'line1' => $addressLine,
            'city' => $city,
            'state' => $state,
            'postalCode' => $postalCode,
            'zipCode' => $postalCode,
            'country' => $country,
            'email' => strtolower(trim((string) $user->email)),
            'phoneNumber' => trim((string) $user->phone),
        ];

        $missing = [];
        foreach ([
            'customerId' => 'provider customer reference',
            'cardUserId' => 'provider card user reference',
            'firstName' => 'first name',
            'lastName' => 'last name',
            'dateOfBirth' => 'date of birth',
            'line1' => 'address',
        ] as $key => $label) {
            if (trim((string) ($profile[$key] ?? '')) === '') {
                $missing[] = $label;
            }
        }

        if ($missing !== []) {
            throw ValidationException::withMessages([
                'card' => [
                    'Complete your profile and approved verification details before upgrading the card limit. Missing: '
                    .implode(', ', $missing)
                    .'.',
                ],
            ]);
        }

        return $profile;
    }

    /**
     * @param  array<string, mixed>  $bankMeta
     */
    private function resolveUpgradeLimitDateOfBirth(User $user, array $bankMeta = []): string
    {
        $candidateValues = [
            $bankMeta['dob'] ?? null,
        ];

        $latestApprovedKyc = KycSubmission::query()
            ->where('user_id', $user->id)
            ->whereRaw('LOWER(status) = ?', ['approved'])
            ->latest('id')
            ->first();

        $providerPayload = $latestApprovedKyc instanceof KycSubmission && is_array($latestApprovedKyc->provider_payload)
            ? $latestApprovedKyc->provider_payload
            : [];

        $candidateValues[] = $this->searchPayloadValue(
            $providerPayload,
            ['date_of_birth', 'dateofbirth', 'dob', 'birth_date', 'birthdate'],
        );
        // Last, the date the person gave at sign-up.
        $candidateValues[] = $user->date_of_birth?->format('Y-m-d');

        foreach ($candidateValues as $candidate) {
            $normalized = $this->normalizeDateForProvider($candidate);
            if ($normalized !== '') {
                return $normalized;
            }
        }

        return '';
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<int, string>  $candidateKeys
     */
    private function searchPayloadValue(array $payload, array $candidateKeys): ?string
    {
        $normalizedKeys = array_map(
            fn (string $key): string => $this->normalizeLookupKey($key),
            $candidateKeys,
        );

        foreach ($payload as $key => $value) {
            if (is_string($key) && in_array($this->normalizeLookupKey($key), $normalizedKeys, true) && is_scalar($value)) {
                $stringValue = trim((string) $value);
                if ($stringValue !== '') {
                    return $stringValue;
                }
            }

            if (is_array($value)) {
                $nested = $this->searchPayloadValue($value, $candidateKeys);
                if ($nested !== null) {
                    return $nested;
                }
            }
        }

        return null;
    }

    private function normalizeDateForProvider(mixed $value): string
    {
        $raw = trim((string) $value);
        if ($raw === '') {
            return '';
        }

        try {
            return Carbon::parse($raw)->format('Y-m-d');
        } catch (\Throwable) {
            return '';
        }
    }

    private function normalizeLookupKey(string $value): string
    {
        return strtolower((string) preg_replace('/[^a-z0-9]+/', '', $value));
    }

    /**
     * @return array{0:string,1:string}
     */
    private function splitUserName(User $user): array
    {
        $firstName = trim((string) $user->firstname);
        $lastName = trim((string) $user->lastname);
        if ($firstName !== '' && $lastName !== '') {
            return [$firstName, $lastName];
        }

        $fullName = trim((string) $user->name);
        if ($fullName === '') {
            return [$firstName, $lastName];
        }

        $parts = preg_split('/\s+/', $fullName) ?: [];
        if ($firstName === '' && $parts !== []) {
            $firstName = (string) array_shift($parts);
        }
        if ($lastName === '' && $parts !== []) {
            $lastName = implode(' ', $parts);
        }

        return [trim($firstName), trim($lastName)];
    }

    private function transformCard(VirtualCard $card): array
    {
        $meta = is_array($card->meta) ? $card->meta : [];
        $controls = is_array($card->controls) ? $card->controls : [];
        $providerStatus = $this->normalizeSandboxCardStatus(
            strtolower((string) ($meta['provider_status'] ?? $card->status)),
        );

        return [
            'id' => (string) $card->id,
            'card_id' => (string) ($card->provider_card_id ?: $card->id),
            'name' => (string) $card->name,
            'reloadable' => ($card->kind ?: 'reloadable') !== 'one_time',
            // ZiiroPay sets card limits itself; only the older Strowallet cards could be raised.
            'limit_upgrade_available' => strtolower((string) config('services.cards.provider', 'ziiropay')) !== 'ziiropay',
            'holder_name' => (string) $card->holder_name,
            'last4' => (string) ($card->last4 ?: '0000'),
            'balance' => (float) $card->balance,
            'currency' => strtoupper((string) $card->currency),
            'valid_from' => (string) ($card->valid_from ?: '--/--'),
            'valid_thru' => (string) ($card->valid_thru ?: '--/--'),
            'status' => (string) $card->status,
            'provider_status' => $providerStatus,
            'brand' => $this->cardBrand($meta),
            // What is printed on the card itself. Ours spend money already loaded
            // onto them, so they are debit cards; the value is kept here so a
            // different product could say something else without touching the app.
            'kind' => strtoupper(trim((string) ($meta['card_kind'] ?? 'DEBIT'))) ?: 'DEBIT',
            // Cards issued before designs were saved have none; the app picks one for them.
            'theme' => in_array($meta['theme'] ?? null, self::CARD_THEMES, true) ? $meta['theme'] : null,
            'settings' => $this->cardSettings($card),
            'controls' => [
                'freeze_card' => (bool) ($controls['freeze_card'] ?? false),
                'online_enabled' => (bool) ($controls['online_enabled'] ?? true),
                'atm_enabled' => (bool) ($controls['atm_enabled'] ?? false),
            ],
            'metadata' => [
                'provider' => (string) ($card->provider ?: 'strowallet'),
                'provider_ref' => (string) ($meta['provider_reference'] ?? ''),
                'provider_card_id' => (string) ($card->provider_card_id ?: ''),
                'provider_customer_id' => (string) ($card->provider_customer_id ?: ''),
                'provider_card_user_id' => (string) ($meta['provider_card_user_id'] ?? ''),
                'provider_synced_at' => (string) ($meta['provider_sync_at'] ?? ''),
                'canceled_at' => optional($card->canceled_at)->toIso8601String(),
            ],
        ];
    }

    /**
     * The card's network: what it was ordered as, else what the provider reports.
     *
     * @param  array<string, mixed>  $meta
     */
    private function cardBrand(array $meta): ?string
    {
        $candidates = [
            $meta['brand'] ?? null,
            data_get($meta, 'provider_details.card_brand'),
            data_get($meta, 'provider_details.card_type'),
        ];
        foreach ($candidates as $candidate) {
            $value = strtolower((string) $candidate);
            if (str_contains($value, 'master')) {
                return 'mastercard';
            }
            if (str_contains($value, 'visa')) {
                return 'visa';
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     */
    private function syncCardFromProviderDetails(VirtualCard $card, array $providerPayload): VirtualCard
    {
        $details = $this->extractCardDetailsPayload($providerPayload);
        $digitsOnly = $this->sanitizeCardNumber((string) (
            data_get($details, 'card_number')
            ?: data_get($details, 'pan')
            ?: data_get($details, 'full_pan')
            ?: ''
        ));
        $last4 = $digitsOnly !== '' ? substr($digitsOnly, -4) : ((string) $card->last4 ?: null);
        $expiry = trim((string) (
            data_get($details, 'expiry')
            ?: data_get($details, 'valid_thru')
            ?: ''
        ));
        [$month, $year] = $this->parseExpiry($expiry);

        $status = $this->normalizeSandboxCardStatus(
            $this->extractProviderStatus($providerPayload, (string) $card->status, $details),
        );
        $balance = $this->extractProviderBalance($providerPayload, $details);
        $providerCardId = $this->extractProviderCardId($providerPayload, $details);
        $providerCustomerId = $this->extractProviderCustomerId($providerPayload, $details);
        $providerCardUserId = $this->extractProviderCardUserId($providerPayload, $details);
        $providerReference = $this->extractProviderReference($providerPayload, $details);
        $validFrom = trim((string) (
            data_get($details, 'valid_from')
            ?: data_get($details, 'start_date')
            ?: ''
        ));

        $meta = array_merge((array) $card->meta, [
            'provider_status' => $status,
            'provider_reference' => $providerReference,
            'provider_card_user_id' => $providerCardUserId,
            'provider_details' => Arr::only($details, [
                'card_id',
                'card_user_id',
                'reference',
                'card_status',
                'last4',
                'expiry',
                'balance',
                'card_brand',
                'card_type',
            ]),
            'provider_payload_last' => $this->providerSnapshot($providerPayload),
            'provider_sync_at' => now()->toIso8601String(),
        ]);

        $card->update([
            'provider_card_id' => $providerCardId !== '' ? $providerCardId : $card->provider_card_id,
            'provider_customer_id' => $providerCustomerId !== '' ? $providerCustomerId : $card->provider_customer_id,
            'status' => $status,
            'balance' => round(max($balance ?? (float) $card->balance, 0), 2),
            'last4' => $last4,
            'valid_from' => $validFrom !== ''
                ? $validFrom
                : ($card->valid_from ?: ($month !== null && $year !== null ? sprintf('%02d/%02d', 1, $year % 100) : null)),
            'valid_thru' => $expiry !== '' ? $expiry : $card->valid_thru,
            'meta' => $meta,
        ]);

        return $card;
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @return array<string, mixed>
     */
    private function extractCardDetailsPayload(array $providerPayload): array
    {
        $details = data_get($providerPayload, 'response.card_detail');
        if (is_array($details)) {
            return $details;
        }

        $details = data_get($providerPayload, 'response.card');
        if (is_array($details)) {
            return $details;
        }

        $details = data_get($providerPayload, 'data.card');
        if (is_array($details)) {
            return $details;
        }

        $details = data_get($providerPayload, 'card');
        if (is_array($details)) {
            return $details;
        }

        $details = data_get($providerPayload, 'response');
        if (is_array($details) && $this->looksLikeCardDetails($details)) {
            return $details;
        }

        $details = data_get($providerPayload, 'data');
        if (is_array($details) && $this->looksLikeCardDetails($details)) {
            return $details;
        }

        return [];
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function looksLikeCardDetails(array $payload): bool
    {
        return
            isset($payload['card_id'])
            || isset($payload['cardId'])
            || isset($payload['card_number'])
            || isset($payload['pan'])
            || isset($payload['card_status'])
            || isset($payload['expiry']);
    }

    private function syncCardFromProviderIfNeeded(
        VirtualCard $card,
        StrowalletVirtualCardService $strowallet,
        bool $force = false,
        bool $withTransactions = false,
        int $minimumIntervalSeconds = 45,
    ): bool {
        if ($this->isStrowalletSandboxMode()) {
            return false;
        }

        $providerCardId = trim((string) $card->provider_card_id);
        if ($providerCardId === '') {
            return false;
        }
        // A made-up sandbox card exists nowhere at ZiiroPay.
        if ($this->isSimulatedCard($providerCardId)) {
            return false;
        }
        // A closed card stays closed. ZiiroPay can't terminate a card, so closing only freezes it
        // there, and its "frozen" (or "active") would otherwise bring the card back.
        if (in_array(strtolower((string) $card->status), ['canceled', 'cancelled'], true)) {
            return false;
        }

        if (! $force && ! $this->shouldSyncCardFromProvider($card, $minimumIntervalSeconds)) {
            return false;
        }

        try {
            $detailsPayload = $strowallet->fetchCardDetails($providerCardId);
            $this->syncCardFromProviderDetails($card, $detailsPayload);
            if ($withTransactions) {
                $this->syncProviderTransactions($card, $strowallet);
            }

            return true;
        } catch (CardProviderUnreachable) {
            $this->providerUnreachable = true;

            return false;
        } catch (RuntimeException) {
            return false;
        }
    }

    private function shouldSyncCardFromProvider(VirtualCard $card, int $minimumIntervalSeconds = 45): bool
    {
        $meta = (array) $card->meta;
        $lastSyncAt = trim((string) ($meta['provider_sync_at'] ?? ''));
        if ($lastSyncAt === '') {
            return true;
        }

        try {
            $lastSync = Carbon::parse($lastSyncAt);
        } catch (\Throwable) {
            return true;
        }

        return $lastSync->lte(now()->subSeconds(max($minimumIntervalSeconds, 0)));
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @param  array<string, mixed>  $details
     */
    private function extractProviderCardId(array $providerPayload, array $details = []): string
    {
        return trim((string) (
            data_get($details, 'card_id')
            ?: data_get($details, 'cardId')
            ?: data_get($details, 'id')
            ?: data_get($providerPayload, 'response.card_id')
            ?: data_get($providerPayload, 'response.cardId')
            ?: data_get($providerPayload, 'response.id')
            ?: data_get($providerPayload, 'data.card_id')
            ?: data_get($providerPayload, 'data.cardId')
            ?: data_get($providerPayload, 'data.card.id')
            ?: data_get($providerPayload, 'card.card_id')
            ?: data_get($providerPayload, 'card.id')
            ?: ''
        ));
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @param  array<string, mixed>  $details
     */
    private function extractProviderCustomerId(array $providerPayload, array $details = []): ?string
    {
        $value = trim((string) (
            data_get($details, 'customer_id')
            ?: data_get($details, 'customerId')
            ?: data_get($providerPayload, 'response.customer_id')
            ?: data_get($providerPayload, 'response.customerId')
            ?: data_get($providerPayload, 'data.customer_id')
            ?: data_get($providerPayload, 'data.customerId')
            ?: data_get($providerPayload, 'card.customer_id')
            ?: data_get($providerPayload, 'card.customerId')
            ?: ''
        ));

        return $value !== '' ? $value : null;
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @param  array<string, mixed>  $details
     */
    private function extractProviderCardUserId(array $providerPayload, array $details = []): ?string
    {
        $value = trim((string) (
            data_get($details, 'card_user_id')
            ?: data_get($details, 'cardUserId')
            ?: data_get($providerPayload, 'response.card_user_id')
            ?: data_get($providerPayload, 'response.cardUserId')
            ?: data_get($providerPayload, 'data.card_user_id')
            ?: data_get($providerPayload, 'data.cardUserId')
            ?: data_get($providerPayload, 'card.card_user_id')
            ?: data_get($providerPayload, 'card.cardUserId')
            ?: ''
        ));

        return $value !== '' ? $value : null;
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @param  array<string, mixed>  $details
     */
    private function extractProviderReference(array $providerPayload, array $details = []): string
    {
        return trim((string) (
            data_get($details, 'reference')
            ?: data_get($details, 'provider_ref')
            ?: data_get($details, 'provider_reference')
            ?: data_get($providerPayload, 'response.reference')
            ?: data_get($providerPayload, 'response.provider_ref')
            ?: data_get($providerPayload, 'response.provider_reference')
            ?: data_get($providerPayload, 'data.reference')
            ?: data_get($providerPayload, 'data.provider_ref')
            ?: data_get($providerPayload, 'provider_ref')
            ?: data_get($providerPayload, 'reference')
            ?: ''
        ));
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @param  array<string, mixed>  $details
     */
    private function extractProviderStatus(array $providerPayload, string $fallback, array $details = []): string
    {
        $rawStatus = trim((string) (
            data_get($details, 'card_status')
            ?: data_get($details, 'status')
            ?: data_get($providerPayload, 'response.card_status')
            ?: data_get($providerPayload, 'response.status')
            ?: data_get($providerPayload, 'data.card_status')
            ?: data_get($providerPayload, 'data.status')
            ?: data_get($providerPayload, 'status')
            ?: $fallback
        ));

        return $this->normalizeCardStatus($rawStatus, $fallback);
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @param  array<string, mixed>  $details
     */
    private function extractProviderBalance(array $providerPayload, array $details = []): ?float
    {
        $raw = data_get($details, 'balance')
            ?? data_get($details, 'available_balance')
            ?? data_get($details, 'card_balance')
            ?? data_get($providerPayload, 'response.balance')
            ?? data_get($providerPayload, 'response.card_balance')
            ?? data_get($providerPayload, 'data.balance')
            ?? data_get($providerPayload, 'data.card.balance')
            ?? null;

        if ($raw === null || $raw === '') {
            return null;
        }

        return (float) $raw;
    }

    private function normalizeCardStatus(string $status, string $fallback = 'active'): string
    {
        $normalized = strtolower(trim($status));
        if ($normalized === '') {
            return strtolower(trim($fallback)) ?: 'active';
        }

        if (str_contains($normalized, 'cancel')) {
            return 'canceled';
        }
        if (str_contains($normalized, 'freeze')) {
            return 'frozen';
        }
        if (in_array($normalized, ['active', 'inactive', 'pending', 'suspended', 'blocked', 'failed'], true)) {
            return $normalized;
        }

        return $normalized;
    }

    private function normalizeSandboxCardStatus(string $status): string
    {
        $normalized = strtolower(trim($status));

        if ($this->isStrowalletSandboxMode() && $normalized === 'pending') {
            return 'active';
        }

        return $normalized !== '' ? $normalized : 'active';
    }

    private function isStrowalletSandboxMode(): bool
    {
        $mode = strtolower(trim((string) (
            ProviderSetting::resolve()?->strowallet_mode
            ?: config('services.strowallet.mode', '')
        )));

        return in_array($mode, ['sandbox', 'test'], true);
    }

    /**
     * @param  array<string, mixed>  $providerPayload
     * @return array<int, array<string, mixed>>
     */
    private function normalizeProviderTransactions(array $providerPayload): array
    {
        $rows = data_get($providerPayload, 'response.card_transactions');
        if (! is_array($rows)) {
            $rows = data_get($providerPayload, 'response.transactions');
        }
        if (! is_array($rows)) {
            $rows = data_get($providerPayload, 'data.transactions');
        }
        if (! is_array($rows)) {
            $rows = data_get($providerPayload, 'transactions');
        }
        if (! is_array($rows)) {
            return [];
        }

        $normalized = [];
        foreach ($rows as $row) {
            if (! is_array($row)) {
                continue;
            }

            $amountRaw = (float) (
                $row['amount']
                ?? $row['transaction_amount']
                ?? $row['value']
                ?? 0
            );
            $direction = strtolower(trim((string) ($row['direction'] ?? '')));
            if ($direction === '') {
                $direction = $amountRaw >= 0 ? 'debit' : 'credit';
            }
            $amount = abs($amountRaw);

            $postedAtRaw = (string) (
                $row['created_at']
                ?? $row['createdAt']
                ?? $row['date']
                ?? $row['timestamp']
                ?? ''
            );

            $transactionId = trim((string) (
                $row['transaction_id']
                ?? $row['id']
                ?? $row['reference']
                ?? ''
            ));
            $providerRef = trim((string) (
                $row['provider_ref']
                ?? $row['reference']
                ?? $row['provider_reference']
                ?? ''
            ));
            if ($transactionId === '' && $providerRef !== '') {
                $transactionId = $providerRef;
            }
            if ($transactionId === '') {
                $transactionId = 'sw-'.md5(json_encode($row));
            }

            $normalized[] = [
                'transaction_id' => $transactionId,
                'provider_ref' => $providerRef !== '' ? $providerRef : $transactionId,
                'type' => strtolower((string) ($row['type'] ?? $row['transaction_type'] ?? 'transaction')),
                'direction' => in_array($direction, ['debit', 'credit'], true) ? $direction : 'debit',
                'amount' => round($amount, 2),
                'currency' => strtoupper((string) ($row['currency'] ?? 'USD')),
                'merchant' => (string) ($row['merchant'] ?? $row['merchant_name'] ?? $row['title'] ?? 'Card activity'),
                'note' => (string) ($row['note'] ?? $row['description'] ?? ''),
                'status' => strtolower((string) ($row['status'] ?? 'completed')),
                'decline_reason' => $this->declineReasonFrom($row, strtolower((string) ($row['status'] ?? ''))),
                'posted_at' => $postedAtRaw,
                'raw' => $row,
            ];
        }

        return $normalized;
    }

    private function syncProviderTransactions(
        VirtualCard $card,
        StrowalletVirtualCardService $strowallet,
    ): void {
        $providerCardId = trim((string) $card->provider_card_id);
        if ($providerCardId === '') {
            return;
        }

        try {
            $providerPayload = $strowallet->fetchCardTransactions($providerCardId);
        } catch (RuntimeException) {
            return;
        }

        $rows = $this->normalizeProviderTransactions($providerPayload);
        $syncedCount = 0;
        // The first sync brings the card's whole history; only payments after it are news.
        $firstSync = empty(data_get($card->meta, 'provider_transactions_sync_at'));
        $fresh = [];
        foreach ($rows as $row) {
            // Our own top-ups and withdrawals come back in the history too: shown once, as ours,
            // and never taken for a card payment.
            if ($this->isOwnMovement($card, $row)) {
                $this->dropHistoryCopies($card, $row);

                continue;
            }
            $postedAt = null;
            if (trim((string) $row['posted_at']) !== '') {
                try {
                    $postedAt = Carbon::parse((string) $row['posted_at']);
                } catch (\Throwable) {
                    $postedAt = null;
                }
            }

            $synced = VirtualCardTransaction::query()->updateOrCreate(
                [
                    'virtual_card_id' => $card->id,
                    'transaction_id' => (string) $row['transaction_id'],
                ],
                [
                    'user_id' => $card->user_id,
                    'provider_ref' => (string) $row['provider_ref'],
                    'type' => (string) $row['type'],
                    'direction' => (string) $row['direction'],
                    'amount' => (float) $row['amount'],
                    'currency' => (string) $row['currency'],
                    'merchant' => (string) $row['merchant'],
                    'note' => (string) $row['note'],
                    'status' => (string) $row['status'],
                    'meta' => array_filter([
                        'provider_row' => CardDataScrubber::scrub((array) $row['raw']),
                        'decline_reason' => $row['decline_reason'],
                    ], fn ($value) => $value !== null),
                    'posted_at' => $postedAt ?? now(),
                ],
            );
            if ($synced->wasRecentlyCreated && ! $firstSync) {
                $fresh[] = $synced;
            }
            $syncedCount++;
        }

        $card->update([
            'meta' => array_merge((array) $card->meta, [
                'provider_transactions_sync_at' => now()->toIso8601String(),
                'provider_transactions_synced_count' => $syncedCount,
            ]),
        ]);

        $this->alertOnNewCardPayments($card, $fresh, $strowallet);
    }

    /**
     * The provider's reason for refusing a card payment, if the row was refused.
     *
     * @param  array<string, mixed>  $row
     */
    private function declineReasonFrom(array $row, string $status): ?string
    {
        if (! preg_match('/declin|fail|reject|error|revers/', $status)) {
            return null;
        }

        foreach (['decline_reason', 'declineReason', 'failure_reason', 'reason', 'response_message', 'responseMessage', 'narrative', 'message'] as $key) {
            $value = trim((string) ($row[$key] ?? ''));
            if ($value !== '') {
                return mb_substr($value, 0, 160);
            }
        }

        return null;
    }

    private function storedDeclineReason(VirtualCardTransaction $row): ?string
    {
        $meta = is_array($row->meta) ? $row->meta : [];
        $stored = trim((string) ($meta['decline_reason'] ?? ''));
        if ($stored !== '') {
            return $stored;
        }

        // Rows synced before the reason was kept still carry the provider's own row.
        $providerRow = is_array($meta['provider_row'] ?? null) ? $meta['provider_row'] : [];

        return $this->declineReasonFrom($providerRow, strtolower((string) $row->status));
    }

    private function mapTransactionRow(VirtualCardTransaction $row): array
    {
        $card = $row->relationLoaded('card') ? $row->card : $row->card()->first();
        $cardId = $card?->provider_card_id ?: (string) $row->virtual_card_id;
        $cardName = $card?->name ?: 'Virtual Card';

        return [
            'id' => (string) $row->id,
            'transaction_id' => (string) ($row->transaction_id ?: $row->id),
            'provider_ref' => (string) ($row->provider_ref ?: ''),
            'card_id' => (string) $cardId,
            'card_name' => (string) $cardName,
            'card' => [
                'id' => (string) ($card?->id ?: $row->virtual_card_id),
                'card_id' => (string) $cardId,
                'name' => (string) $cardName,
            ],
            'merchant' => (string) ($row->merchant ?: 'Card activity'),
            'note' => (string) ($row->note ?: ''),
            'type' => (string) $row->type,
            'direction' => (string) $row->direction,
            'amount' => (float) $row->amount,
            'currency' => strtoupper((string) $row->currency),
            // Waiting on a person is still pending, as far as the customer is concerned.
            'status' => $row->status === 'review' ? 'pending' : (string) $row->status,
            'decline_reason' => $this->storedDeclineReason($row),
            'provider_reference' => (string) ($row->provider_ref ?: ''),
            'created_at' => optional($row->posted_at)->toIso8601String() ?? optional($row->created_at)->toIso8601String(),
            'created_at_diff' => optional($row->posted_at)->toIso8601String() ?? optional($row->created_at)->toIso8601String(),
        ];
    }

    private function notifyCardEvent(
        User $user,
        VirtualCard $card,
        string $title,
        string $message,
        string $type,
    ): void {
        $this->notifications->notify(
            $user,
            $title,
            $message,
            [
                'category' => 'system',
                'type' => $type,
                'card_id' => $card->id,
                'provider_card_id' => $card->provider_card_id,
                'status' => strtoupper((string) $card->status),
                'currency' => strtoupper((string) $card->currency),
            ],
            [
                'category' => 'system',
                'type' => $type,
                'email_subject' => $title,
            ],
        );
    }

    private function sanitizeCardNumber(string $value): string
    {
        return preg_replace('/\D+/', '', $value) ?? '';
    }

    private function maskCardNumber(string $digitsOnly, string $last4): string
    {
        if ($digitsOnly === '' || strlen($digitsOnly) < 4) {
            return '**** **** **** '.$last4;
        }

        return '**** **** **** '.substr($digitsOnly, -4);
    }

    /**
     * @return array{0:int|null,1:int|null}
     */
    private function parseExpiry(string $expiry): array
    {
        if (preg_match('/^(?<month>\d{1,2})\/(?<year>\d{2,4})$/', trim($expiry), $matches) !== 1) {
            return [null, null];
        }

        $month = (int) $matches['month'];
        $year = (int) $matches['year'];
        if ($year < 100) {
            $year += 2000;
        }

        if ($month < 1 || $month > 12) {
            return [null, null];
        }

        return [$month, $year];
    }

    private function csvValue(string $value): string
    {
        $escaped = str_replace('"', '""', $value);

        return '"'.$escaped.'"';
    }
}
