<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AddMoneyIntent;
use App\Models\BenefitOffer;
use App\Models\DonationPayment;
use App\Models\EducationFeePayment;
use App\Models\InvestmentPosition;
use App\Models\InvestmentPositionEvent;
use App\Models\MicrofinancePayment;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class FinanceModuleController extends Controller
{
    public function investmentHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = InvestmentPosition::query()->with('user')->latest('id');
        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('reference', 'like', "%{$needle}%")
                    ->orWhere('title', 'like', "%{$needle}%")
                    ->orWhere('product_code', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('firstname', 'like', "%{$needle}%")
                            ->orWhere('lastname', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%")
                            ->orWhere('phone', 'like', "%{$needle}%");
                    });
            });
        }
        if ($filters['status'] !== '') {
            $query->whereRaw('LOWER(status) = ?', [$filters['status']]);
        }

        return view('admin.operations.investment_history', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Investment History',
            'subtitle' => 'All user investment positions',
        ]);
    }

    public function investmentInterestHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'type' => strtolower(trim((string) $request->string('type'))),
        ];

        $query = InvestmentPositionEvent::query()
            ->with(['user', 'investmentPosition'])
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('related_reference', 'like', "%{$needle}%")
                    ->orWhere('title', 'like', "%{$needle}%")
                    ->orWhere('description', 'like', "%{$needle}%")
                    ->orWhereHas('investmentPosition', function (Builder $invQuery) use ($needle): void {
                        $invQuery
                            ->where('reference', 'like', "%{$needle}%")
                            ->orWhere('title', 'like', "%{$needle}%")
                            ->orWhere('product_code', 'like', "%{$needle}%");
                    })
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('firstname', 'like', "%{$needle}%")
                            ->orWhere('lastname', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['type'] !== '') {
            $query->whereRaw('LOWER(event_type) = ?', [$filters['type']]);
        }

        return view('admin.operations.investment_interest', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Interest History',
            'subtitle' => 'Investment payout/profit events',
        ]);
    }

    public function investmentPlan(): View
    {
        $plans = ServiceCatalogItem::query()
            ->where('service_key', 'investment')
            ->latest('id')
            ->get();

        return view('admin.operations.investment_plan', [
            'title' => 'Investment Plan',
            'subtitle' => 'Configured investment products',
            'rows' => $plans,
        ]);
    }

    public function investmentTime(): View
    {
        $distribution = InvestmentPosition::query()
            ->selectRaw('tenure_months, COUNT(*) as total')
            ->groupBy('tenure_months')
            ->orderBy('tenure_months')
            ->get();

        return view('admin.operations.investment_time', [
            'title' => 'Investment Time',
            'subtitle' => 'Tenure distribution from live positions',
            'rows' => $distribution,
        ]);
    }

    public function donationHistory(Request $request): View
    {
        return $this->renderPaymentOperation(
            model: DonationPayment::query()->with('user'),
            request: $request,
            searchColumns: ['reference', 'campaign_id', 'campaign_name', 'cause', 'donor_name', 'donor_email'],
            statusBucket: strtolower(trim((string) $request->string('status'))),
            title: 'Donation History',
            subtitle: 'Donation transactions and statuses',
            view: 'admin.operations.donation',
        );
    }

    public function donationCharities(): View
    {
        $charities = DonationPayment::query()
            ->selectRaw('COALESCE(campaign_name, cause, campaign_id, \"Unknown\") as charity, COUNT(*) as total, SUM(campaign_amount) as amount')
            ->groupBy('charity')
            ->orderByDesc('total')
            ->limit(100)
            ->get();

        return view('admin.operations.charity', [
            'title' => 'Manage Charity',
            'subtitle' => 'Charity distribution from donation history',
            'rows' => $charities,
        ]);
    }

    public function educationFee(Request $request, string $bucket = 'all'): View
    {
        return $this->renderPaymentOperation(
            model: EducationFeePayment::query()->with('user'),
            request: $request,
            searchColumns: ['reference', 'institution_id', 'institution_name', 'student_name', 'student_identifier', 'fee_type'],
            statusBucket: strtolower($bucket),
            title: 'Education Fee',
            subtitle: 'Education payment operations',
            view: 'admin.operations.education',
        );
    }

    public function educationInstitutes(): View
    {
        $rows = EducationFeePayment::query()
            ->selectRaw('COALESCE(institution_name, institution_id, \"Unknown\") as institute, COUNT(*) as total, SUM(payout_amount) as amount')
            ->groupBy('institute')
            ->orderByDesc('total')
            ->limit(200)
            ->get();

        return view('admin.operations.institutes', [
            'title' => 'Manage Institution',
            'subtitle' => 'Institution distribution from education payments',
            'rows' => $rows,
        ]);
    }

    public function educationCategories(): View
    {
        $rows = EducationFeePayment::query()
            ->selectRaw('COALESCE(fee_type, \"Uncategorized\") as category, COUNT(*) as total, SUM(payout_amount) as amount')
            ->groupBy('category')
            ->orderByDesc('total')
            ->get();

        return view('admin.operations.categories', [
            'title' => 'Institution Category',
            'subtitle' => 'Category distribution by fee type',
            'rows' => $rows,
            'label' => 'Category',
        ]);
    }

    public function microfinance(Request $request, string $bucket = 'all'): View
    {
        return $this->renderPaymentOperation(
            model: MicrofinancePayment::query()->with('user'),
            request: $request,
            searchColumns: ['reference', 'institution_id', 'institution_name', 'member_name', 'member_identifier', 'registered_mobile', 'branch_name'],
            statusBucket: strtolower($bucket),
            title: 'Microfinance',
            subtitle: 'Microfinance payment operations',
            view: 'admin.operations.microfinance',
        );
    }

    public function microfinanceNgo(): View
    {
        $rows = MicrofinancePayment::query()
            ->selectRaw('COALESCE(institution_name, institution_id, \"Unknown\") as ngo, COUNT(*) as total, SUM(payout_amount) as amount')
            ->groupBy('ngo')
            ->orderByDesc('total')
            ->limit(200)
            ->get();

        return view('admin.operations.categories', [
            'title' => 'Manage NGO',
            'subtitle' => 'NGO distribution from microfinance payments',
            'rows' => $rows,
            'label' => 'NGO',
        ]);
    }

    public function paymentOffers(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = BenefitOffer::query()->latest('id');
        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('title', 'like', "%{$needle}%")
                    ->orWhere('merchant_name', 'like', "%{$needle}%")
                    ->orWhere('offer_code', 'like', "%{$needle}%")
                    ->orWhere('category', 'like', "%{$needle}%");
            });
        }
        if ($filters['status'] === 'active') {
            $query->where('is_active', true);
        } elseif ($filters['status'] === 'inactive') {
            $query->where('is_active', false);
        }

        return view('admin.operations.payment_offers', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Payment Offers',
            'subtitle' => 'Offer catalog and status',
        ]);
    }

    public function storePaymentOffer(Request $request): RedirectResponse
    {
        $data = $this->validatePaymentOffer($request);

        BenefitOffer::query()->create($this->hydratePaymentOffer($request, $data));

        return back()->with('status', 'Offer created successfully.');
    }

    public function updatePaymentOffer(Request $request, BenefitOffer $offer): RedirectResponse
    {
        $data = $this->validatePaymentOffer($request, $offer->id);

        $offer->fill($this->hydratePaymentOffer($request, $data))->save();

        return back()->with('status', 'Offer updated successfully.');
    }

    public function deletePaymentOffer(BenefitOffer $offer): RedirectResponse
    {
        $offer->delete();

        return back()->with('status', 'Offer deleted successfully.');
    }

    public function moduleChargeSettings(string $module): View
    {
        $moduleKey = strtolower(trim($module));
        $labels = [
            'send-money' => 'Send Money Charge Setting',
            'cashin' => 'Cash In Charge Setting',
            'payment' => 'Payment Charge Setting',
            'bank-transfer' => 'Bank Transfer Charge Setting',
            'microfinance' => 'Microfinance Charge Setting',
            'education' => 'Education Fee Charge Setting',
            'utility-bill' => 'Utility Bill Charge Setting',
        ];

        return view('admin.operations.module_config', [
            'title' => $labels[$moduleKey] ?? 'Module Setting',
            'subtitle' => 'Operational charge settings page is now active',
            'module' => $moduleKey,
        ]);
    }

    public function cashInHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = AddMoneyIntent::query()
            ->with('user')
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('intent_id', 'like', "%{$needle}%")
                    ->orWhere('provider_reference', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('firstname', 'like', "%{$needle}%")
                            ->orWhere('lastname', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['status'] !== '') {
            $query->whereRaw('LOWER(status) = ?', [$filters['status']]);
        }

        return view('admin.operations.add_money', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => ['q' => $filters['q'], 'method' => '', 'status' => $filters['status']],
            'title' => 'CashIn History',
            'subtitle' => 'Cash in intents and confirmation records',
        ]);
    }

    public function paymentHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = Transaction::query()
            ->with('user')
            ->whereIn('type', ['payment', 'bill_pay', 'mfs_transfer', 'airtime', 'donation', 'education', 'microfinance', 'gift_card'])
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('tx_ref', 'like', "%{$needle}%")
                    ->orWhere('description', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('firstname', 'like', "%{$needle}%")
                            ->orWhere('lastname', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['status'] !== '') {
            $query->whereRaw('LOWER(status) = ?', [$filters['status']]);
        }

        return view('admin.operations.transactions', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Payment History',
            'subtitle' => 'Payment-related ledger transactions',
        ]);
    }

    private function renderPaymentOperation(
        Builder $model,
        Request $request,
        array $searchColumns,
        string $statusBucket,
        string $title,
        string $subtitle,
        string $view,
    ): View {
        $statusMap = [
            'all' => null,
            'pending' => ['pending', 'created', 'processing', 'initiated'],
            'approved' => ['approved', 'success', 'successful', 'completed', 'paid'],
            'rejected' => ['rejected', 'failed', 'cancelled', 'canceled'],
        ];

        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => $statusBucket,
        ];

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $model->where(function (Builder $builder) use ($needle, $searchColumns): void {
                foreach ($searchColumns as $index => $column) {
                    if ($index === 0) {
                        $builder->where($column, 'like', "%{$needle}%");
                    } else {
                        $builder->orWhere($column, 'like', "%{$needle}%");
                    }
                }

                $builder->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                    $userQuery
                        ->where('name', 'like', "%{$needle}%")
                        ->orWhere('firstname', 'like', "%{$needle}%")
                        ->orWhere('lastname', 'like', "%{$needle}%")
                        ->orWhere('username', 'like', "%{$needle}%")
                        ->orWhere('email', 'like', "%{$needle}%")
                        ->orWhere('phone', 'like', "%{$needle}%");
                });
            });
        }

        $allowedStatuses = $statusMap[$statusBucket] ?? null;
        if (is_array($allowedStatuses) && count($allowedStatuses)) {
            $model->where(function (Builder $builder) use ($allowedStatuses): void {
                foreach ($allowedStatuses as $status) {
                    $builder->orWhereRaw('LOWER(status) = ?', [$status]);
                }
            });
        }

        return view($view, [
            'rows' => $model->latest('id')->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => $title,
            'subtitle' => $subtitle,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function validatePaymentOffer(Request $request, ?int $ignoreId = null): array
    {
        $offerCodeRule = 'nullable|string|max:80';
        if ($request->filled('offer_code')) {
            $offerCodeRule = 'nullable|string|max:80|unique:benefit_offers,offer_code';
            if ($ignoreId) {
                $offerCodeRule .= ','.$ignoreId;
            }
        }

        return $request->validate([
            'title' => ['required', 'string', 'max:140'],
            'merchant_name' => ['nullable', 'string', 'max:120'],
            'discount_type' => ['required', 'string', 'in:percent,fixed'],
            'discount' => ['required', 'numeric', 'min:0'],
            'discount_text' => ['nullable', 'string', 'max:60'],
            'description' => ['nullable', 'string', 'max:1500'],
            'category' => ['nullable', 'string', 'max:80'],
            'badge' => ['nullable', 'string', 'max:60'],
            'color' => ['required', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'offer_code' => explode('|', $offerCodeRule),
            'min_spend_amount' => ['nullable', 'numeric', 'min:0'],
            'min_spend_currency' => ['nullable', 'string', 'max:3'],
            'max_discount' => ['nullable', 'numeric', 'min:0'],
            'usage_limit_per_user' => ['nullable', 'integer', 'min:0', 'max:999999'],
            'sort_order' => ['required', 'integer', 'min:0', 'max:999999'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'is_active' => ['nullable', 'boolean'],
            'is_featured' => ['nullable', 'boolean'],
            'claim_required' => ['nullable', 'boolean'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function hydratePaymentOffer(Request $request, array $data): array
    {
        return [
            'title' => trim((string) $data['title']),
            'merchant_name' => trim((string) ($data['merchant_name'] ?? '')) ?: null,
            'discount_type' => strtolower(trim((string) $data['discount_type'])),
            'discount' => (float) $data['discount'],
            'discount_text' => trim((string) ($data['discount_text'] ?? '')) ?: null,
            'description' => trim((string) ($data['description'] ?? '')) ?: null,
            'category' => trim((string) ($data['category'] ?? '')) ?: null,
            'badge' => trim((string) ($data['badge'] ?? '')) ?: null,
            'color' => strtoupper(trim((string) $data['color'])),
            'offer_code' => strtoupper(trim((string) ($data['offer_code'] ?? ''))) ?: null,
            'min_spend_amount' => $data['min_spend_amount'] !== null ? (float) $data['min_spend_amount'] : null,
            'min_spend_currency' => strtoupper(trim((string) ($data['min_spend_currency'] ?? ''))) ?: null,
            'max_discount' => $data['max_discount'] !== null ? (float) $data['max_discount'] : null,
            'usage_limit_per_user' => $data['usage_limit_per_user'] !== null ? (int) $data['usage_limit_per_user'] : null,
            'sort_order' => (int) $data['sort_order'],
            'starts_at' => $data['starts_at'] ? (string) $data['starts_at'] : null,
            'ends_at' => $data['ends_at'] ? (string) $data['ends_at'] : null,
            'is_active' => $request->boolean('is_active'),
            'is_featured' => $request->boolean('is_featured'),
            'claim_required' => $request->boolean('claim_required'),
        ];
    }
}
