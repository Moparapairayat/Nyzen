<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Transaction;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\View\View;

class TransactionController extends Controller
{
    public function index(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
            'type' => strtolower(trim((string) $request->string('type'))),
            'currency' => strtoupper(trim((string) $request->string('currency'))),
        ];

        $query = Transaction::query()
            ->with(['user:id,name,firstname,lastname,username,email,phone'])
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

        if ($filters['type'] !== '') {
            $query->whereRaw('LOWER(type) = ?', [$filters['type']]);
        }

        if ($filters['currency'] !== '') {
            $query->whereRaw('UPPER(currency) = ?', [$filters['currency']]);
        }

        return view('admin.transactions.index', [
            'transactions' => $query->paginate(25)->withQueryString(),
            'filters' => $filters,
        ]);
    }
}
