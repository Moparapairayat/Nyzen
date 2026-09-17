<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\KycSubmission;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\View\View;

class DashboardController extends Controller
{
    public function index(): View
    {
        $todayStart = Carbon::now()->startOfDay();
        $todayEnd = Carbon::now()->endOfDay();

        $userCount = User::query()->where('role', 'user')->count();
        $merchantCount = User::query()->where('role', 'merchant')->count();
        $activeUsers = User::query()
            ->whereIn('role', ['user', 'merchant'])
            ->where('account_status', 'active')
            ->count();

        $pendingKycCount = KycSubmission::query()
            ->whereIn('status', ['pending', 'submitted', 'processing', 'session_created', 'in_review', 'escalated'])
            ->count();
        $approvedKycCount = KycSubmission::query()
            ->whereIn('status', ['approved', 'verified', 'success'])
            ->count();

        $todayTransactions = Transaction::query()
            ->whereBetween('created_at', [$todayStart, $todayEnd]);

        $todayTransactionCount = (clone $todayTransactions)->count();
        $todayVolume = (float) ((clone $todayTransactions)->sum('amount') ?: 0);

        $recentTransactions = Transaction::query()
            ->with('user:id,name,username,email,role')
            ->latest('id')
            ->limit(10)
            ->get();

        return view('admin.dashboard', [
            'stats' => [
                'users' => $userCount,
                'merchants' => $merchantCount,
                'active_users' => $activeUsers,
                'kyc_pending' => $pendingKycCount,
                'kyc_approved' => $approvedKycCount,
                'today_transactions' => $todayTransactionCount,
                'today_volume' => round($todayVolume, 2),
            ],
            'recentTransactions' => $recentTransactions,
        ]);
    }
}
