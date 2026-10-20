<?php

use App\Models\SupportTicketAttachment;
use App\Models\User;
use App\Support\MediaStorage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

/*
 * Uploads go where config/filesystems.php says: profile photos to the public media disk,
 * support attachments to the private disk, which only ever hands out links that expire.
 */

beforeEach(function () {
    Http::fake();
    config(['filesystems.media_disk' => 'r2-public', 'filesystems.private_disk' => 'r2-private']);
    Storage::fake('public');
    Storage::fake('r2-public');
    Storage::fake('r2-private');
    Storage::disk('r2-private')->buildTemporaryUrlsUsing(
        fn (string $path, $expiration) => "https://private.test/{$path}?expires=".$expiration->getTimestamp(),
    );
    $this->user = User::factory()->create();
});

function squareJpeg(): string
{
    $image = imagecreatetruecolor(300, 300);
    ob_start();
    imagejpeg($image);

    return (string) ob_get_clean();
}

it('stores a new profile photo on the media disk and removes the old one', function () {
    Storage::disk('r2-public')->put('avatars/old.jpg', 'old');
    $this->user->forceFill(['profile_photo_path' => 'avatars/old.jpg'])->save();

    $response = $this->actingAs($this->user, 'sanctum')->post(
        '/api/v1/profile/avatar',
        ['avatar' => UploadedFile::fake()->createWithContent('me.jpg', squareJpeg())],
        ['Accept' => 'application/json'],
    )->assertOk();

    $path = (string) $this->user->fresh()->profile_photo_path;
    Storage::disk('r2-public')->assertExists($path);
    Storage::disk('r2-public')->assertMissing('avatars/old.jpg');
    Storage::disk('public')->assertMissing($path);
    expect($path)->toMatch('#^avatars/[0-9a-f-]{36}\.jpg$#')
        ->and($response->json('avatar.url'))->toContain($path);
});

it('keeps support attachments private and links to them only for a few minutes', function () {
    $response = $this->actingAs($this->user, 'sanctum')->post(
        '/api/v1/ticket/upload',
        ['file' => UploadedFile::fake()->createWithContent('statement.pdf', '%PDF-1.4 test')],
        ['Accept' => 'application/json'],
    )->assertCreated();

    $attachment = SupportTicketAttachment::query()->firstOrFail();
    Storage::disk('r2-private')->assertExists($attachment->storage_path);
    Storage::disk('public')->assertMissing($attachment->storage_path);
    expect($attachment->storage_path)->not->toContain('statement')
        ->and($response->json('attachment.url'))->toStartWith('https://private.test/support/attachments/')
        ->and($response->json('attachment.url'))->toContain('expires=');
});

it('still links to attachments uploaded before the private disk existed', function () {
    Storage::disk('public')->put('support/attachments/legacy.png', 'png');

    expect(MediaStorage::temporaryUrl('support/attachments/legacy.png'))->toContain('support/attachments/legacy.png')
        ->and(MediaStorage::temporaryUrl('support/attachments/legacy.png'))->not->toContain('private.test');
});

it('moves earlier uploads to the cloud disks and clears them from this server', function () {
    Storage::disk('public')->put('avatars/a.jpg', 'photo');
    Storage::disk('public')->put('support/attachments/b.pdf', 'doc');
    $this->user->forceFill(['profile_photo_path' => 'avatars/a.jpg'])->save();
    SupportTicketAttachment::create([
        'attachment_key' => 'att-test', 'user_id' => $this->user->id, 'name' => 'b.pdf',
        'storage_path' => 'support/attachments/b.pdf', 'content_type' => 'application/pdf', 'size' => 3,
        'is_temporary' => false, 'meta' => [],
    ]);

    $this->artisan('media:move-to-cloud', ['--dry-run' => true])->assertSuccessful();
    Storage::disk('public')->assertExists('avatars/a.jpg');
    Storage::disk('r2-public')->assertMissing('avatars/a.jpg');

    $this->artisan('media:move-to-cloud')->assertSuccessful();
    Storage::disk('r2-public')->assertExists('avatars/a.jpg');
    Storage::disk('r2-private')->assertExists('support/attachments/b.pdf');
    Storage::disk('public')->assertMissing('avatars/a.jpg');
    Storage::disk('public')->assertMissing('support/attachments/b.pdf');

    // Running it again finds nothing left to do.
    $this->artisan('media:move-to-cloud')->expectsOutputToContain('Moved 0 file(s).')->assertSuccessful();
});

it('refuses to move anything while the disks still point at this server', function () {
    config(['filesystems.media_disk' => 'public', 'filesystems.private_disk' => 'local']);

    $this->artisan('media:move-to-cloud')->assertFailed();
});
