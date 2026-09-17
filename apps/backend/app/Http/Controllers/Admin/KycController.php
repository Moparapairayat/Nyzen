<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\KycSubmission;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\View\View;

class KycController extends Controller
{
    public function index(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
            'provider' => strtolower(trim((string) $request->string('provider'))),
        ];

        $query = KycSubmission::query()
            ->with(['user:id,name,firstname,lastname,username,email,phone'])
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('provider_session_id', 'like', "%{$needle}%")
                    ->orWhere('provider_reference_id', 'like', "%{$needle}%")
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

        if ($filters['provider'] !== '') {
            $query->whereRaw('LOWER(provider) = ?', [$filters['provider']]);
        }

        return view('admin.kyc.index', [
            'submissions' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
        ]);
    }
}
