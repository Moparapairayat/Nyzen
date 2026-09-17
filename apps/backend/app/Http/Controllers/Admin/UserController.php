<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\View\View;

class UserController extends Controller
{
    public function index(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'role' => strtolower(trim((string) $request->string('role'))),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = User::query()->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('name', 'like', "%{$needle}%")
                    ->orWhere('firstname', 'like', "%{$needle}%")
                    ->orWhere('lastname', 'like', "%{$needle}%")
                    ->orWhere('username', 'like', "%{$needle}%")
                    ->orWhere('email', 'like', "%{$needle}%")
                    ->orWhere('phone', 'like', "%{$needle}%");
            });
        }

        if ($filters['role'] !== '') {
            $query->whereRaw('LOWER(role) = ?', [$filters['role']]);
        }

        if ($filters['status'] !== '') {
            $query->whereRaw('LOWER(account_status) = ?', [$filters['status']]);
        }

        return view('admin.users.index', [
            'users' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
        ]);
    }
}
