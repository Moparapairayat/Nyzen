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

it('takes a PNG too', function () {
    $image = imagecreatetruecolor(300, 300);
    ob_start();
    imagepng($image);
    $png = (string) ob_get_clean();
    $file = UploadedFile::fake()->createWithContent('photo.png', $png);

    $this->actingAs($this->user, 'sanctum')->post('/api/v1/profile/avatar', ['avatar' => $file], ['Accept' => 'application/json'])->assertOk();
    expect(storedAvatar($this->user))->toBeInstanceOf(GdImage::class);
});

it('refuses anything but JPG or PNG, whatever the file is called', function () {
    $image = imagecreatetruecolor(300, 300);
    ob_start();
    imagewebp($image);
    $webp = (string) ob_get_clean();

    $named = fn (string $name, string $bytes) => $this->actingAs($this->user, 'sanctum')
        ->post('/api/v1/profile/avatar', ['avatar' => UploadedFile::fake()->createWithContent($name, $bytes)], ['Accept' => 'application/json']);

    $named('photo.webp', $webp)->assertStatus(422)->assertJsonPath('errors.avatar.0', 'Use a JPG or PNG photo.');
    $named('photo.jpg', $webp)->assertStatus(422);
    $named('photo.jpg', 'not a picture at all')->assertStatus(422);
    expect($this->user->fresh()->profile_photo_path)->toBeNull();
});

it('refuses a photo over 5 MB', function () {
    $file = UploadedFile::fake()->createWithContent('photo.jpg', halvesJpeg(400, 400))->size(5121);

    $this->actingAs($this->user, 'sanctum')->post('/api/v1/profile/avatar', ['avatar' => $file], ['Accept' => 'application/json'])
        ->assertStatus(422)
        ->assertJsonPath('errors.avatar.0', 'That photo is over 5 MB. Choose a smaller one.');
});

it('refuses a photo too small to fill the circle', function () {
    uploadAvatar($this, halvesJpeg(150, 150))->assertStatus(422)
        ->assertJsonPath('errors.avatar.0', 'That photo is too small. Use one at least 200 pixels across.');
});

it('refuses a photo of more pixels than can be opened', function () {
    expect(AvatarImage::fitsInMemory((function () {
        $path = tempnam(sys_get_temp_dir(), 'av');
        file_put_contents($path, halvesJpeg(400, 400));

        return $path;
    })()))->toBeTrue();

    // A PNG header that claims 10,000 × 10,000 pixels.
    $header = "\x89PNG\r\n\x1a\n".pack('N', 13).'IHDR'.pack('NN', 10000, 10000)."\x08\x02\x00\x00\x00";
    $path = tempnam(sys_get_temp_dir(), 'av');
    file_put_contents($path, $header.pack('N', crc32('IHDR'.substr($header, 16, 13))));
    expect(AvatarImage::fitsInMemory($path))->toBeFalse();
});

it('allows only a few uploads a minute', function () {
    foreach (range(1, 5) as $ignored) {
        uploadAvatar($this, halvesJpeg(300, 300))->assertOk();
    }
    uploadAvatar($this, halvesJpeg(300, 300))->assertStatus(429);
});
