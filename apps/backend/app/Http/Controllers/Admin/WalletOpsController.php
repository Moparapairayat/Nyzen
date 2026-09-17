<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AddMoneyIntent;
use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\GiftCardOrder;
use App\Models\RequestMoney;
use App\Models\Transaction;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\View\View;

class WalletOpsController extends Controller
{
    public function addMoney(Request $request, string $bucket = 'all'): View
    {
        $statusMap = [
            'all' => null,
            'pending' => ['pending', 'created', 'processing'],
            'approved' => ['approved', 'confirmed', 'success', 'successful'],
            'rejected' => ['rejected', 'failed', 'cancelled', 'canceled'],
            'successful' => ['confirmed', 'success', 'successful'],
            'initiated' => ['created', 'initiated', 'pending'],
        ];

        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower($bucket),
            'method' => strtoupper(trim((string) $request->string('method'))),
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
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%")
                            ->orWhere('phone', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['method'] !== '') {
            $query->whereRaw('UPPER(method_code) = ?', [$filters['method']]);
        }

        $allowedStatuses = $statusMap[$filters['status']] ?? null;
        if (is_array($allowedStatuses) && count($allowedStatuses)) {
            $query->where(function (Builder $builder) use ($allowedStatuses): void {
                foreach ($allowedStatuses as $status) {
                    $builder->orWhereRaw('LOWER(status) = ?', [$status]);
                }
            });
        }

        return view('admin.operations.add_money', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Add Money',
            'subtitle' => 'User deposit/add-money intents',
        ]);
    }

    public function sendMoneyHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = Transaction::query()
            ->with('user')
            ->where('type', 'send_money')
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
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%")
                            ->orWhere('phone', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['status'] !== '') {
            $query->whereRaw('LOWER(status) = ?', [$filters['status']]);
        }

        return view('admin.operations.transactions', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Send Money History',
            'subtitle' => 'P2P transfer activity',
        ]);
    }

    public function requestMoneyHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = RequestMoney::query()
            ->with(['requester', 'recipient'])
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('reference', 'like', "%{$needle}%")
                    ->orWhere('recipient_identifier', 'like', "%{$needle}%")
                    ->orWhereHas('requester', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('firstname', 'like', "%{$needle}%")
                            ->orWhere('lastname', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%")
                            ->orWhere('phone', 'like', "%{$needle}%");
                    })
                    ->orWhereHas('recipient', function (Builder $userQuery) use ($needle): void {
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

        return view('admin.operations.request_money', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Request Money',
            'subtitle' => 'User money request lifecycle',
        ]);
    }

    public function airtimeHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = AirtimeTopup::query()
            ->with('user')
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('reference', 'like', "%{$needle}%")
                    ->orWhere('recipient_mobile', 'like', "%{$needle}%")
                    ->orWhere('operator_name', 'like', "%{$needle}%")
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

        return view('admin.operations.airtime', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Airtime Topup History',
            'subtitle' => 'Mobile recharge orders',
        ]);
    }

    public function billHistory(Request $request, string $bucket = 'all'): View
    {
        $statusMap = [
            'all' => null,
            'processing' => ['pending', 'processing', 'created'],
            'approved' => ['approved', 'success', 'successful', 'completed'],
            'refunded' => ['refunded'],
        ];

        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower($bucket),
        ];

        $query = BillPayment::query()
            ->with('user')
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('reference', 'like', "%{$needle}%")
                    ->orWhere('biller_name', 'like', "%{$needle}%")
                    ->orWhere('biller_id', 'like', "%{$needle}%")
                    ->orWhere('account_number', 'like', "%{$needle}%")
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

        $allowedStatuses = $statusMap[$filters['status']] ?? null;
        if (is_array($allowedStatuses) && count($allowedStatuses)) {
            $query->where(function (Builder $builder) use ($allowedStatuses): void {
                foreach ($allowedStatuses as $status) {
                    $builder->orWhereRaw('LOWER(status) = ?', [$status]);
                }
            });
        }

        return view('admin.operations.bill', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Utility Bill Payments',
            'subtitle' => 'Bill processing and settlement records',
        ]);
    }

    public function giftCardHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = GiftCardOrder::query()
            ->with('user')
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('reference', 'like', "%{$needle}%")
                    ->orWhere('brand_name', 'like', "%{$needle}%")
                    ->orWhere('product_name', 'like', "%{$needle}%")
                    ->orWhere('category_name', 'like', "%{$needle}%")
                    ->orWhere('recipient_name', 'like', "%{$needle}%")
                    ->orWhere('recipient_email', 'like', "%{$needle}%")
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

        return view('admin.operations.gift_card', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'Gift Card Purchase History',
            'subtitle' => 'User gift card orders',
        ]);
    }
}
