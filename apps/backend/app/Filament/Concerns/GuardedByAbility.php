<?php

namespace App\Filament\Concerns;

use App\Support\AdminAudit;
use Illuminate\Database\Eloquent\Model;

/**
 * A screen only those whose role allows it can open. Nothing is created, edited or deleted
 * through the generic screens: every change goes through an action that uses the app's own
 * services and is written to the audit log.
 */
trait GuardedByAbility
{
    abstract protected static function ability(): string;

    public static function canViewAny(): bool
    {
        return AdminAudit::may(static::ability());
    }

    public static function canView(Model $record): bool
    {
        return static::canViewAny();
    }

    public static function canCreate(): bool
    {
        return false;
    }

    public static function canEdit(Model $record): bool
    {
        return false;
    }

    public static function canDelete(Model $record): bool
    {
        return false;
    }

    public static function canDeleteAny(): bool
    {
        return false;
    }
}
