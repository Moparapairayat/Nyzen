<?php

namespace App\Http\Middleware;

use App\Models\ApiIdempotencyKey;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

class HandleIdempotency
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (! $this->isWriteMethod($request->method())) {
            return $next($request);
        }

        $key = trim((string) $request->header('Idempotency-Key'));
        if ($key === '') {
            return $next($request);
        }

        if (mb_strlen($key) > 120) {
            return response()->json([
                'message' => 'Idempotency-Key is too long.',
            ], 422);
        }

        $userId = $request->user()?->id;
        $endpoint = (string) ($request->route()?->getName() ?: strtoupper($request->method()).' '.$request->path());
        $requestHash = $this->hashRequest($request);
        $lockKey = sprintf(
            'idempotency:%s:%s:%s',
            (string) ($userId ?? 'guest'),
            sha1($endpoint),
            sha1($key),
        );
        $lock = Cache::lock($lockKey, 120);

        if (! $lock->get()) {
            $lockedRecord = ApiIdempotencyKey::query()
                ->where('user_id', $userId)
                ->where('idempotency_key', $key)
                ->where('endpoint', $endpoint)
                ->first();

            if ($lockedRecord && $lockedRecord->request_hash === $requestHash && $lockedRecord->is_completed) {
                $response = new Response(
                    content: (string) ($lockedRecord->response_body ?? ''),
                    status: (int) ($lockedRecord->status_code ?: 200),
                    headers: ['Content-Type' => 'application/json'],
                );
                $response->headers->set('X-Idempotent-Replay', '1');
                $response->headers->set('X-Idempotency-Key', $key);

                return $response;
            }

            return response()->json([
                'message' => 'A request with this Idempotency-Key is already in progress.',
            ], 409);
        }

        try {
            $record = ApiIdempotencyKey::query()
                ->where('user_id', $userId)
                ->where('idempotency_key', $key)
                ->where('endpoint', $endpoint)
                ->first();

            if ($record) {
                if ($record->request_hash !== $requestHash) {
                    return response()->json([
                        'message' => 'Idempotency key has already been used with a different request payload.',
                    ], 422);
                }

                if ($record->is_completed) {
                    $response = new Response(
                        content: (string) ($record->response_body ?? ''),
                        status: (int) ($record->status_code ?: 200),
                        headers: ['Content-Type' => 'application/json'],
                    );
                    $response->headers->set('X-Idempotent-Replay', '1');
                    $response->headers->set('X-Idempotency-Key', $key);

                    return $response;
                }
            } else {
                $record = ApiIdempotencyKey::query()->create([
                    'user_id' => $userId,
                    'idempotency_key' => $key,
                    'endpoint' => $endpoint,
                    'request_hash' => $requestHash,
                    'expires_at' => now()->addHours(24),
                ]);
            }

            $response = $next($request);

            $record->update([
                'status_code' => $response->getStatusCode(),
                'response_body' => $response->getContent(),
                'is_completed' => $response->getStatusCode() < 500,
            ]);

            $response->headers->set('X-Idempotency-Key', $key);

            return $response;
        } finally {
            optional($lock)->release();
        }
    }

    private function isWriteMethod(string $method): bool
    {
        return in_array(strtoupper($method), ['POST', 'PUT', 'PATCH', 'DELETE'], true);
    }

    private function hashRequest(Request $request): string
    {
        $payload = [
            'query' => $this->canonicalize($request->query()),
            'body' => $this->canonicalize($request->all()),
        ];

        return hash('sha256', (string) json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }

    private function canonicalize(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        if (array_is_list($value)) {
            return array_map(fn ($item) => $this->canonicalize($item), $value);
        }

        ksort($value);
        $normalized = [];
        foreach ($value as $key => $item) {
            $normalized[(string) $key] = $this->canonicalize($item);
        }

        return $normalized;
    }
}
