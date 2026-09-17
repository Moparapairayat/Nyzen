<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\QrCodeService;
use chillerlan\QRCode\QRCode;
use chillerlan\QRCode\QROptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class QrCodeController extends Controller
{
    public function __construct(private readonly QrCodeService $qrCodeService) {}

    public function show(Request $request): JsonResponse
    {
        $validated = $this->validateQrPayload($request);

        $qr = $this->qrCodeService->buildUserQr(
            user: $request->user(),
            amount: $validated['amount'],
            note: $validated['note'],
        );

        return response()->json($this->serializeQrPayload($qr));
    }

    public function scan(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string', 'max:4000'],
        ]);

        $scan = $this->qrCodeService->scan($request->user(), (string) $validated['code']);

        return response()->json([
            'scan' => $scan,
        ]);
    }

    public function download(Request $request): JsonResponse
    {
        $validated = $this->validateQrPayload($request, true);

        $qr = $this->qrCodeService->buildUserQr(
            user: $request->user(),
            amount: $validated['amount'],
            note: $validated['note'],
        );

        return response()->json(array_merge(
            $this->serializeQrPayload($qr),
            [
                'download' => $this->buildDownloadPayload((string) $qr['qr_value'], $validated['format']),
            ],
        ));
    }

    public function remove(Request $request): JsonResponse
    {
        $qr = $this->qrCodeService->rotateUserQr($request->user());

        return response()->json(array_merge(
            [
                'message' => 'QR code reset successful.',
            ],
            $this->serializeQrPayload($qr),
        ));
    }

    /**
     * @return array{amount:?float,note:?string,format:string}
     */
    private function validateQrPayload(Request $request, bool $withFormat = false): array
    {
        $rules = [
            'amount' => ['nullable', 'numeric', 'min:0.01', 'max:9999999'],
            'note' => ['nullable', 'string', 'max:200'],
        ];

        if ($withFormat) {
            $rules['format'] = ['nullable', 'string', 'in:svg,png'];
        }

        $validated = $request->validate($rules);

        $amount = null;
        if (array_key_exists('amount', $validated) && $validated['amount'] !== null) {
            $amount = round((float) $validated['amount'], 2);
        }

        $note = null;
        if (array_key_exists('note', $validated) && $validated['note'] !== null) {
            $trimmed = trim((string) $validated['note']);
            $note = $trimmed !== '' ? $trimmed : null;
        }

        $format = strtolower((string) ($validated['format'] ?? 'svg'));
        if (! in_array($format, ['svg', 'png'], true)) {
            $format = 'svg';
        }

        return [
            'amount' => $amount,
            'note' => $note,
            'format' => $format,
        ];
    }

    /**
     * @param  array{user:\App\Models\User,wallet_id:string,qr_value:string,token:string,expires_at:string,amount:?float,note:?string}  $qr
     * @return array<string,mixed>
     */
    private function serializeQrPayload(array $qr): array
    {
        $user = $qr['user'];

        return [
            'qr' => [
                'value' => (string) $qr['qr_value'],
                'token' => (string) $qr['token'],
                'expires_at' => (string) $qr['expires_at'],
                'amount' => $qr['amount'],
                'note' => $qr['note'],
            ],
            'wallet' => [
                'id' => (string) $qr['wallet_id'],
                'display_name' => (string) $user->name,
                'username' => $user->username ? (string) $user->username : null,
                'phone' => $user->phone ? (string) $user->phone : null,
            ],
            'generated_at' => now()->toIso8601String(),
        ];
    }

    /**
     * @return array{filename:string,mime_type:string,base64:string,data_uri:string}
     */
    private function buildDownloadPayload(string $qrValue, string $format): array
    {
        $format = strtolower(trim($format));
        if (! in_array($format, ['svg', 'png'], true)) {
            $format = 'svg';
        }

        if ($format === 'png' && ! extension_loaded('gd')) {
            throw ValidationException::withMessages([
                'format' => ['PNG download is unavailable because GD extension is not enabled. Use SVG format.'],
            ]);
        }

        $mimeType = $format === 'png' ? 'image/png' : 'image/svg+xml';
        $outputType = $format === 'png' ? QRCode::OUTPUT_IMAGE_PNG : QRCode::OUTPUT_MARKUP_SVG;

        try {
            $qrBinary = (new QRCode(new QROptions([
                'outputType' => $outputType,
                'outputBase64' => false,
                'eccLevel' => QRCode::ECC_M,
                'scale' => 10,
                'addQuietzone' => true,
            ])))->render($qrValue);
        } catch (\Throwable $exception) {
            throw ValidationException::withMessages([
                'code' => ['Unable to generate downloadable QR image right now.'],
            ]);
        }

        if (! is_string($qrBinary) || $qrBinary === '') {
            throw ValidationException::withMessages([
                'code' => ['Unable to generate downloadable QR image right now.'],
            ]);
        }

        $base64 = base64_encode($qrBinary);

        return [
            'filename' => sprintf('nyzen-qr-%s.%s', now()->format('Ymd-His'), $format),
            'mime_type' => $mimeType,
            'base64' => $base64,
            'data_uri' => sprintf('data:%s;base64,%s', $mimeType, $base64),
        ];
    }
}
