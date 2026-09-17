<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AdminAccess;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class AdminManagerController extends Controller
{
    public function index(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'role' => strtolower(trim((string) $request->string('role'))),
        ];

        $roles = AdminAccess::allowedRoles();
        $query = User::query()
            ->whereIn('role', $roles)
            ->latest('id');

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

        if ($filters['role'] !== '' && in_array($filters['role'], $roles, true)) {
            $query->whereRaw('LOWER(role) = ?', [$filters['role']]);
        }

        return view('admin.admins.index', [
            'admins' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'roles' => $roles,
            'isSuperAdmin' => strtolower((string) optional($request->user())->role) === 'super_admin',
        ]);
    }

    public function updateRole(Request $request, User $user): RedirectResponse
    {
        $actor = $request->user();
        if (strtolower((string) optional($actor)->role) !== 'super_admin') {
            abort(403);
        }

        $roles = AdminAccess::allowedRoles();
        $validated = $request->validate([
            'role' => ['required', 'string', 'in:'.implode(',', $roles)],
        ]);

        if ((int) $user->id === (int) optional($actor)->id) {
            return back()->with('status', 'You cannot change your own role from this panel.');
        }

        $user->forceFill([
            'role' => strtolower((string) $validated['role']),
        ])->save();

        return back()->with('status', 'Admin role updated successfully.');
    }
}
