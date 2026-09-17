<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Models\UserDeviceToken;
use App\Services\OneSignalService;
use Illuminate\Console\Command;

class TestOneSignalPushCommand extends Command
{
    protected $signature = 'notifications:test-push
        {userId? : Target user ID. Defaults to latest user with a registered device token}
        {--title=NyZen Test Notification : Push title}
        {--message=Your NyZen push setup is working. : Push message}';

    protected $description = 'Send a test push notification to a NyZen user through OneSignal.';

    public function handle(OneSignalService $oneSignal): int
    {
        if (! $oneSignal->isConfigured()) {
            $this->error('OneSignal is not configured. Set ONESIGNAL_APP_ID and ONESIGNAL_API_KEY first.');

            return self::FAILURE;
        }

        $userId = $this->argument('userId');
        $user = null;

        if ($userId !== null) {
            $user = User::query()->find((int) $userId);
            if (! $user instanceof User) {
                $this->error("User {$userId} not found.");

                return self::FAILURE;
            }
        } else {
            $user = User::query()
                ->whereIn('id', UserDeviceToken::query()->select('user_id')->distinct())
                ->latest('id')
                ->first();

            if (! $user instanceof User) {
                $this->warn('No subscribed user found in user_device_tokens. Open the app, enable Push Notifications, then try again.');

                return self::SUCCESS;
            }
        }

        $tokenCount = UserDeviceToken::query()->where('user_id', $user->id)->count();
        $this->line("Target user: {$user->id} | {$user->name} | {$user->email}");
        $this->line("Registered device tokens: {$tokenCount}");

        $title = trim((string) $this->option('title'));
        $message = trim((string) $this->option('message'));

        $sent = $oneSignal->sendToUser($user, $title, $message, [
            'category' => 'system',
            'type' => 'test_push',
            'sent_at' => now()->toIso8601String(),
            'source' => 'artisan',
        ]);

        if (! $sent) {
            $this->error('OneSignal rejected the test push request. Check backend logs and provider credentials.');

            return self::FAILURE;
        }

        $this->info('Test push request sent to OneSignal.');
        $this->line('If the device is subscribed, the notification should arrive shortly.');

        return self::SUCCESS;
    }
}
