<?php

namespace App\Jobs;

use App\Models\AdminBroadcast;
use App\Models\User;
use App\Services\UserNotificationService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * Delivers an announcement to its audience, a couple of hundred customers at a time, each through
 * their own notification settings (in the app, and as a push where they allow it). Sent once:
 * a finished announcement is never sent again.
 */
class SendAdminBroadcast implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    public int $timeout = 1800;

    public function __construct(public readonly int $broadcastId) {}

    public function handle(UserNotificationService $notifications): void
    {
        $broadcast = AdminBroadcast::query()->find($this->broadcastId);
        if (! $broadcast instanceof AdminBroadcast || $broadcast->finished_at !== null) {
            return;
        }

        $sent = 0;
        AdminBroadcast::audienceQuery($broadcast->audience)->select('id')->chunkById(200, function ($users) use ($broadcast, $notifications, &$sent): void {
            foreach ($users as $row) {
                $user = User::query()->find($row->id);
                if (! $user instanceof User) {
                    continue;
                }
                try {
                    $notifications->notify($user, $broadcast->title, $broadcast->message,
                        ['category' => 'system', 'type' => 'announcement', 'reference' => 'broadcast-'.$broadcast->id],
                        ['category' => 'system', 'type' => 'announcement']);
                    $sent++;
                } catch (\Throwable $exception) {
                    report($exception);
                }
            }
            $broadcast->update(['recipients' => $sent]);
        });

        $broadcast->update(['recipients' => $sent, 'finished_at' => now()]);
    }
}
