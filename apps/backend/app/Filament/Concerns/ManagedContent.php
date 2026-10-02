<?php

namespace App\Filament\Concerns;

use App\Support\AdminAudit;
use Illuminate\Database\Eloquent\Model;

/**
 * App content the team writes and edits itself (FAQs, policies, coupons): whoever holds the
 * ability can open, add and change it. Removing is allowed only where the resource says so.
 */
trait ManagedContent
{
    abstract protected static function ability(): string;

    protected static function canRemove(): bool
    {
        return true;
    }

    public static function canViewAny(): bool
    {
        return AdminAudit::may(static::ability());
    }

    public static function canCreate(): bool
    {
        return static::canViewAny();
    }

    public static function canEdit(Model $record): bool
    {
        return static::canViewAny();
    }

    public static function canDelete(Model $record): bool
    {
        return static::canViewAny() && static::canRemove();
    }

    public static function canDeleteAny(): bool
    {
        return false;
    }
}
