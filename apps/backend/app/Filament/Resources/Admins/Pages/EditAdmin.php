<?php

namespace App\Filament\Resources\Admins\Pages;

use App\Filament\Resources\Admins\AdminResource;
use App\Models\Admin;
use App\Support\AdminAudit;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\EditRecord;
use Illuminate\Validation\ValidationException;

class EditAdmin extends EditRecord
{
    protected static string $resource = AdminResource::class;

    /** The last active owner can't be turned off or demoted: someone must be able to run the team. */
    protected function beforeSave(): void
    {
        $data = $this->form->getState();
        /** @var Admin $admin */
        $admin = $this->getRecord();
        $leavesOwners = $admin->role === Admin::OWNER
            && (($data['role'] ?? Admin::OWNER) !== Admin::OWNER || ! ($data['is_active'] ?? true));
        if ($leavesOwners && Admin::query()->where('role', Admin::OWNER)->where('is_active', true)->whereKeyNot($admin->id)->doesntExist()) {
            Notification::make()->title('Keep at least one active owner.')->danger()->send();

            throw ValidationException::withMessages(['data.role' => 'Keep at least one active owner.']);
        }
    }

    protected function afterSave(): void
    {
        $record = $this->getRecord();
        AdminAudit::record('team.edit', 'Changed '.$record->getAttribute('email').' (role '.$record->getAttribute('role').', '.($record->getAttribute('is_active') ? 'active' : 'off').')', $record);
    }
}
