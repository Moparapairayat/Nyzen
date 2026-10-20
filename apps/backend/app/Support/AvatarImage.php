<?php

namespace App\Support;

/**
 * Turns an uploaded photo into the square profile picture: turned upright by its EXIF orientation,
 * cut to the square the user framed in the app (or the middle one), and saved as a 512px JPEG.
 * Re-encoding also drops the photo's metadata, such as where it was taken.
 */
class AvatarImage
{
    public const SIZE = 512;

    /** The largest photo accepted, in KB: 5 MB. */
    public const MAX_KB = 5120;

    /** The shortest side a photo may have, in pixels. */
    public const MIN_SIDE = 200;

    /** The most pixels opened (a 48 MP phone photo is about this): each costs 4–5 bytes in memory. */
    public const MAX_PIXELS = 50_000_000;

    /** Whether the file really is a JPEG or a PNG, read from its own header, whatever it is called. */
    public static function isJpegOrPng(string $file): bool
    {
        $size = @getimagesize($file);

        return is_array($size) && in_array($size[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG], true);
    }

    /** Whether the photo can be opened without running out of memory, judged from its header alone. */
    public static function fitsInMemory(string $file): bool
    {
        $size = @getimagesize($file);

        return is_array($size) && $size[0] > 0 && $size[1] > 0 && $size[0] * $size[1] <= self::MAX_PIXELS;
    }

    /**
     * @param  array{x: float, y: float, size: float}|null  $crop  The square as fractions: x of the
     *                                                             width, y of the height, size of the shorter side.
     * @return string|null JPEG bytes, or null when the image can't be read.
     */
    public static function square(string $file, ?array $crop): ?string
    {
        $bytes = @file_get_contents($file);
        if ($bytes === false || $bytes === '') {
            return null;
        }
        $image = @imagecreatefromstring($bytes);
        if ($image === false) {
            return null;
        }

        $image = self::upright($image, self::jpegOrientation($bytes));
        $width = imagesx($image);
        $height = imagesy($image);
        $short = min($width, $height);

        if ($crop !== null) {
            $side = (int) round(max(0.05, min(1.0, $crop['size'])) * $short);
            $x = (int) round(max(0.0, $crop['x']) * $width);
            $y = (int) round(max(0.0, $crop['y']) * $height);
        } else {
            $side = $short;
            $x = intdiv($width - $side, 2);
            $y = intdiv($height - $side, 2);
        }
        $side = max(1, min($side, $width, $height));
        $x = max(0, min($x, $width - $side));
        $y = max(0, min($y, $height - $side));

        $out = imagecreatetruecolor(self::SIZE, self::SIZE);
        // Transparent PNGs land on white rather than black.
        imagefill($out, 0, 0, (int) imagecolorallocate($out, 255, 255, 255));
        imagecopyresampled($out, $image, 0, 0, $x, $y, self::SIZE, self::SIZE, $side, $side);

        ob_start();
        imagejpeg($out, null, 88);

        return (string) ob_get_clean();
    }

    private static function upright(\GdImage $image, int $orientation): \GdImage
    {
        if (in_array($orientation, [2, 4, 5, 7], true)) {
            imageflip($image, IMG_FLIP_HORIZONTAL);
        }
        $angle = match ($orientation) {
            3, 4 => 180,
            5, 6 => 270,
            7, 8 => 90,
            default => 0,
        };
        if ($angle === 0) {
            return $image;
        }
        $turned = imagerotate($image, $angle, 0);

        return $turned === false ? $image : $turned;
    }

    /**
     * The EXIF orientation tag of a JPEG (1 when there is none), read straight from the bytes so it
     * doesn't need PHP's exif extension.
     */
    public static function jpegOrientation(string $bytes): int
    {
        if (! str_starts_with($bytes, "\xFF\xD8")) {
            return 1;
        }
        $length = strlen($bytes);
        $offset = 2;
        while ($offset + 4 <= $length && $bytes[$offset] === "\xFF") {
            $marker = ord($bytes[$offset + 1]);
            $segment = unpack('n', substr($bytes, $offset + 2, 2));
            $segmentLength = is_array($segment) ? (int) $segment[1] : 0;
            if ($marker === 0xE1 && substr($bytes, $offset + 4, 6) === "Exif\0\0") {
                return self::tiffOrientation(substr($bytes, $offset + 10, max(0, $segmentLength - 8)));
            }
            if ($marker === 0xDA || $segmentLength < 2) {
                break;
            }
            $offset += 2 + $segmentLength;
        }

        return 1;
    }

    private static function tiffOrientation(string $tiff): int
    {
        if (strlen($tiff) < 8) {
            return 1;
        }
        $little = substr($tiff, 0, 2) === 'II';
        $short = fn (int $at): int => (int) (unpack($little ? 'v' : 'n', substr($tiff, $at, 2))[1] ?? 0);
        $long = fn (int $at): int => (int) (unpack($little ? 'V' : 'N', substr($tiff, $at, 4))[1] ?? 0);

        $ifd = $long(4);
        if ($ifd + 2 > strlen($tiff)) {
            return 1;
        }
        $count = $short($ifd);
        for ($i = 0; $i < $count; $i++) {
            $entry = $ifd + 2 + $i * 12;
            if ($entry + 12 > strlen($tiff)) {
                break;
            }
            if ($short($entry) === 0x0112) {
                $value = $short($entry + 8);

                return $value >= 1 && $value <= 8 ? $value : 1;
            }
        }

        return 1;
    }
}
