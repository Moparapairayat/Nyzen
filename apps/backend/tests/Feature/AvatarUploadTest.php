<?php

use App\Models\User;
use App\Support\AvatarImage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

/*
 * A profile photo is kept as the square the user framed in the app: turned upright, cut, and saved
 * as a 512px JPEG without the original's metadata.
 */

beforeEach(function () {
    Http::fake();
    Storage::fake('public');
    $this->user = User::factory()->create();
});

/** A JPEG, red on the left half and blue on the right, optionally tagged with an EXIF orientation. */
function halvesJpeg(int $width, int $height, ?int $orientation = null): string
{
    $image = imagecreatetruecolor($width, $height);
    imagefilledrectangle($image, 0, 0, intdiv($width, 2) - 1, $height - 1, (int) imagecolorallocate($image, 255, 0, 0));
    imagefilledrectangle($image, intdiv($width, 2), 0, $width - 1, $height - 1, (int) imagecolorallocate($image, 0, 0, 255));
    ob_start();
    imagejpeg($image, null, 95);
    $jpeg = (string) ob_get_clean();
    if ($orientation === null) {
        return $jpeg;
    }
    $tiff = "II*\0".pack('V', 8).pack('v', 1).pack('vvVvv', 0x0112, 3, 1, $orientation, 0).pack('V', 0);
    $app1 = "Exif\0\0".$tiff;

    return "\xFF\xD8\xFF\xE1".pack('n', strlen($app1) + 2).$app1.substr($jpeg, 2);
}

function uploadAvatar($test, string $bytes, array $crop = [])
{
    $file = UploadedFile::fake()->createWithContent('photo.jpg', $bytes);

    return $test->actingAs($test->user, 'sanctum')->post('/api/v1/profile/avatar', ['avatar' => $file, ...$crop], ['Accept' => 'application/json']);
}

function storedAvatar(User $user): GdImage
{
    $path = (string) $user->fresh()->profile_photo_path;
    expect($path)->toEndWith('.jpg');

    return imagecreatefromstring(Storage::disk('public')->get($path));
}

function colourAt(GdImage $image, int $x, int $y): string
{
    $rgb = imagecolorat($image, $x, $y);
    [$r, $b] = [($rgb >> 16) & 0xFF, $rgb & 0xFF];

    return $r > 150 && $b < 100 ? 'red' : ($b > 150 && $r < 100 ? 'blue' : 'other');
}

it('keeps the square the user framed', function () {
    uploadAvatar($this, halvesJpeg(400, 200), ['crop_x' => 0.5, 'crop_y' => 0, 'crop_size' => 1])->assertOk();

    $image = storedAvatar($this->user);
    expect([imagesx($image), imagesy($image)])->toBe([512, 512])
        ->and(colourAt($image, 20, 256))->toBe('blue')
        ->and(colourAt($image, 490, 256))->toBe('blue');
});

it('takes the middle square when nothing was framed', function () {
    uploadAvatar($this, halvesJpeg(400, 200))->assertOk();

    $image = storedAvatar($this->user);
    expect(colourAt($image, 20, 256))->toBe('red')
        ->and(colourAt($image, 490, 256))->toBe('blue');
});

it('turns a sideways phone photo upright before cutting it', function () {
    // Orientation 6: shown turned a quarter clockwise, so red ends up on top.
    uploadAvatar($this, halvesJpeg(400, 200, 6), ['crop_x' => 0, 'crop_y' => 0, 'crop_size' => 1])->assertOk();

    $image = storedAvatar($this->user);
    expect(colourAt($image, 256, 20))->toBe('red')
        ->and(colourAt($image, 256, 490))->toBe('red');
});

it('reads the orientation without the exif extension', function () {
    expect(AvatarImage::jpegOrientation(halvesJpeg(40, 20, 8)))->toBe(8)
        ->and(AvatarImage::jpegOrientation(halvesJpeg(40, 20)))->toBe(1)
        ->and(AvatarImage::jpegOrientation('not an image'))->toBe(1);
});

it('removes the photo, file and all', function () {
    uploadAvatar($this, halvesJpeg(400, 200))->assertOk();
    $path = (string) $this->user->fresh()->profile_photo_path;
    Storage::disk('public')->assertExists($path);

    $this->actingAs($this->user, 'sanctum')->deleteJson('/api/v1/profile/avatar')->assertOk();

    expect($this->user->fresh()->profile_photo_path)->toBeNull();
    Storage::disk('public')->assertMissing($path);
});

it('refuses a crop that is only half given', function () {
    uploadAvatar($this, halvesJpeg(400, 200), ['crop_x' => 0.2])->assertStatus(422);
});
