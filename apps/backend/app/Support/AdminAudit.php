<?php

namespace App\Support;

use App\Models\Admin;
use App\Models\AdminAuditLog;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;

/** Writes down what the signed-in admin just did. */
final class AdminAudit
{
    /**
     * @param  array<string, mixed>  $details
     */
    public static function record(string $action, string $summary, ?Model $subject = null, array $details = []): AdminAuditLog
    {
        $admin = Auth::guard('admin')->user();

        return AdminAuditLog::query()->create([
            'admin_id' => $admin instanceof Admin ? $admin->id : null,
            'action' => $action,
            'subject_type' => $subject !== null ? $subject::class : null,
            'subject_id' => $subject?->getKey(),
            'summary' => mb_substr($summary, 0, 255),
            'details' => $details !== [] ? $details : null,
            'ip' => request()->ip(),
        ]);
    }

    /** The signed-in admin, if any. */
    public static function admin(): ?Admin
    {
        $admin = Auth::guard('admin')->user();

        return $admin instanceof Admin ? $admin : null;
    }

    /** Whether the signed-in admin may do this. */
    public static function may(string $ability): bool
    {
        return self::admin()?->may($ability) ?? false;
    }
}
