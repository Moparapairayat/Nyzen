<?php

namespace App\Services;

use App\Models\ProviderSetting;
use App\Models\User;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class DiditService
{
    private bool $enabled;

    private string $environment;

    private string $apiKey;

    private string $workflowId;

    private string $baseUrl;

    private ?string $callbackUrl;

    private string $callbackMethod;

    private string $language;

    private bool $sendNotificationEmails;

    private string $webhookSecret;

    private int $timeoutSeconds;

    private string $createSessionPath;

    private string $sessionPathTemplate;

    private string $sessionDecisionPathTemplate;

    public function __construct()
    {
        $settings = ProviderSetting::resolve();

        $this->enabled = (bool) ($settings?->didit_enabled ?? true);
        $this->environment = strtolower(trim((string) ($settings?->didit_environment ?: config('services.didit.environment', 'live')))) ?: 'live';
        $this->apiKey = trim((string) ($settings?->didit_api_key ?: config('services.didit.api_key', '')));
        $this->workflowId = trim((string) ($settings?->didit_workflow_id ?: config('services.didit.workflow_id', '')));
        $this->baseUrl = rtrim(
            trim((string) ($settings?->didit_base_url ?: config('services.didit.base_url', 'https://verification.didit.me'))),
            '/',
        );

        $configuredCallbackUrl = trim((string) ($settings?->didit_callback_url ?: config('services.didit.callback_url', '')));
        $this->callbackUrl = preg_match('/^https?:\/\//i', $configuredCallbackUrl) === 1
            ? $configuredCallbackUrl
            : null;
        $this->callbackMethod = trim((string) ($settings?->didit_callback_method ?: config('services.didit.callback_method', 'initiator'))) ?: 'initiator';
        $this->language = trim((string) ($settings?->didit_language ?: config('services.didit.language', 'en'))) ?: 'en';
        $this->sendNotificationEmails = (bool) ($settings?->didit_send_notification_emails ?? config('services.didit.send_notification_emails', false));
        $this->webhookSecret = trim((string) ($settings?->didit_webhook_secret ?: config('services.didit.webhook_secret', '')));
        $this->timeoutSeconds = max((int) ($settings?->didit_timeout_seconds ?: config('services.didit.timeout_seconds', 25)), 5);
        $this->createSessionPath = trim((string) config('services.didit.create_session_path', '/v3/session/'));
        $this->sessionPathTemplate = trim((string) config('services.didit.session_path_template', '/v3/session/{sessionId}/decision/'));
        $this->sessionDecisionPathTemplate = trim((string) config('services.didit.session_decision_path_template', '/v3/session/{sessionId}/decision/'));
    }

    /**
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>
     */
    public function createSession(User $user, array $context = []): array
    {
        $this->assertConfigured();

        $payload = [
            'workflow_id' => $this->workflowId,
            'vendor_data' => $this->buildVendorData($user),
            'contact_details' => [
                'email' => strtolower(trim((string) $user->email)),
                'language' => $this->language,
                'email_lang' => $this->language,
                'send_notification_email' => $this->sendNotificationEmails,
                'send_notification_emails' => $this->sendNotificationEmails,
            ],
        ];

        if ($this->callbackUrl !== null) {
            $payload['callback'] = $this->callbackUrl;
            $payload['callback_method'] = $this->callbackMethod;
        }

        $response = $this->http()->post(
            $this->url($this->createSessionPath !== '' ? $this->createSessionPath : '/v3/session/'),
            $payload,
        );

        return $this->decodeResponse($response, 'create session');
    }

    /**
     * @return array<string, mixed>
     */
    public function retrieveSession(string $sessionId): array
    {
        $this->assertConfigured();

        $sessionId = trim($sessionId);
        if ($sessionId === '') {
            throw new RuntimeException('Didit session ID is required.');
        }

        $path = $this->replaceSessionId(
            $this->sessionPathTemplate !== '' ? $this->sessionPathTemplate : '/v3/session/{sessionId}/decision/',
            $sessionId,
        );

        $response = $this->http()->get($this->url($path));

        return $this->decodeResponse($response, 'retrieve session');
    }

    /**
     * @return array<string, mixed>
     */
    public function retrieveSessionDecision(string $sessionId): array
    {
        $this->assertConfigured();

        $sessionId = trim($sessionId);
        if ($sessionId === '') {
            throw new RuntimeException('Didit session ID is required.');
        }

        $path = $this->replaceSessionId(
            $this->sessionDecisionPathTemplate !== ''
                ? $this->sessionDecisionPathTemplate
                : '/v3/session/{sessionId}/decision/',
            $sessionId,
        );

        $response = $this->http()->get($this->url($path));

        return $this->decodeResponse($response, 'retrieve session decision');
    }

    public function isWebhookSecretConfigured(): bool
    {
        return $this->webhookSecret !== '';
    }

    public function environment(): string
    {
        return $this->environment;
    }

    /**
     * @return array{ok:bool,warnings:list<string>,environment:string,base_url:string}
     */
    public function health(): array
    {
        $warnings = [];
        $lowerBase = strtolower($this->baseUrl);
        $isSandboxUrl = str_contains($lowerBase, 'sandbox') || str_contains($lowerBase, 'test');

        if ($this->environment === 'live' && $isSandboxUrl) {
            $warnings[] = 'Didit environment is live but base URL looks like sandbox/test.';
        }

        if ($this->environment === 'sandbox' && ! $isSandboxUrl) {
            $warnings[] = 'Didit environment is sandbox but base URL does not look like sandbox/test.';
        }

        if (app()->environment('production') && $this->environment !== 'live') {
            $warnings[] = 'Production app should not use sandbox Didit environment.';
        }

        if ($this->callbackUrl === null) {
            $warnings[] = 'Didit callback URL is not configured.';
        }

        if ($this->webhookSecret === '') {
            $warnings[] = 'Didit webhook secret is not configured.';
        }

        return [
            'ok' => $warnings === [],
            'warnings' => $warnings,
            'environment' => $this->environment,
            'base_url' => $this->baseUrl,
        ];
    }

    /**
     * Whether a webhook really came from Didit: X-Signature-V2 over the body exactly as sent,
     * within five minutes of its timestamp.
     */
    public function verifyWebhookSignature(
        string $rawBody,
        ?string $timestampHeader,
        ?string $signatureV2Header,
    ): bool {
        if ($this->webhookSecret === '') {
            return false;
        }

        $timestamp = trim((string) $timestampHeader);
        if (! ctype_digit($timestamp)) {
            return false;
        }

        $time = (int) $timestamp;
        if (abs(time() - $time) > 300) {
            return false;
        }

        $signatureV2 = $this->normalizeSignature($signatureV2Header);
        if ($signatureV2 === null) {
            return false;
        }

        // Decoded as objects, so an empty {} stays {} (as arrays it would come back as []).
        $decoded = json_decode($rawBody, false);
        if (! is_object($decoded)) {
            return false;
        }
        $expected = hash_hmac('sha256', $this->canonicalizePayload($decoded), $this->webhookSecret);

        return hash_equals($expected, $signatureV2);
    }

    private function assertConfigured(): void
    {
        if (! $this->enabled) {
            throw new RuntimeException('Didit provider is currently disabled.');
        }

        $this->assertEnvironmentSafety();

        if ($this->apiKey === '') {
            throw new RuntimeException('Didit API key is not configured.');
        }

        if ($this->workflowId === '') {
            throw new RuntimeException('Didit workflow ID is not configured.');
        }
    }

    private function assertEnvironmentSafety(): void
    {
        $lowerBase = strtolower($this->baseUrl);
        $isSandboxUrl = str_contains($lowerBase, 'sandbox') || str_contains($lowerBase, 'test');

        if (app()->environment('production')) {
            if ($this->environment !== 'live') {
                throw new RuntimeException('Didit sandbox environment is blocked in production.');
            }

            if ($isSandboxUrl) {
                throw new RuntimeException('Didit sandbox/test base URL is blocked in production.');
            }
        }

        if ($this->environment === 'live' && $isSandboxUrl) {
            Log::warning('Didit environment mismatch: live environment using sandbox/test URL.', [
                'base_url' => $this->baseUrl,
            ]);
        }

        if ($this->environment === 'sandbox' && ! $isSandboxUrl) {
            Log::warning('Didit environment mismatch: sandbox environment using non-sandbox URL.', [
                'base_url' => $this->baseUrl,
            ]);
        }
    }

    private function http(): PendingRequest
    {
        return Http::asJson()
            ->acceptJson()
            ->timeout($this->timeoutSeconds)
            ->withToken($this->apiKey)
            ->withHeaders([
                'x-api-key' => $this->apiKey,
            ]);
    }

    private function url(string $path): string
    {
        return $this->baseUrl.'/'.ltrim($path, '/');
    }

    private function replaceSessionId(string $template, string $sessionId): string
    {
        return str_replace('{sessionId}', $sessionId, $template);
    }

    /** The same for every attempt: Didit keeps one person per vendor_data, with their history. */
    private function buildVendorData(User $user): string
    {
        return 'nyzen_user_'.$user->id;
    }

    /**
     * @return array<string, mixed>
     */
    private function decodeResponse(Response $response, string $operation): array
    {
        $payload = $response->json();
        if (! $response->successful()) {
            $message = $this->extractMessage(is_array($payload) ? $payload : null);
            throw new RuntimeException(
                "Didit {$operation} failed with HTTP {$response->status()}: "
                .($message !== '' ? $message : 'Unexpected provider response.'),
            );
        }

        if (! is_array($payload)) {
            throw new RuntimeException("Didit {$operation} returned invalid payload.");
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>|null  $payload
     */
    private function extractMessage(?array $payload): string
    {
        if ($payload === null) {
            return '';
        }

        $message = $payload['message'] ?? null;
        if (is_string($message) && trim($message) !== '') {
            return trim($message);
        }

        $detail = $payload['detail'] ?? null;
        if (is_string($detail) && trim($detail) !== '') {
            return trim($detail);
        }

        $error = $payload['error'] ?? null;
        if (is_string($error) && trim($error) !== '') {
            return trim($error);
        }

        $errors = $payload['errors'] ?? null;
        if (is_array($errors)) {
            $flattened = [];
            array_walk_recursive($errors, function ($value) use (&$flattened): void {
                if (is_scalar($value)) {
                    $flattened[] = (string) $value;
                }
            });

            return trim(implode(' | ', array_filter($flattened)));
        }

        return '';
    }

    private function normalizeSignature(?string $signature): ?string
    {
        if (! is_string($signature)) {
            return null;
        }

        $value = trim($signature);
        if ($value === '') {
            return null;
        }

        if (str_contains($value, '=')) {
            $value = (string) str($value)->afterLast('=');
        }

        return strtolower(trim($value));
    }

    private function canonicalizePayload(object $payload): string
    {
        $normalized = $this->canonicalizeValue($payload);

        return (string) json_encode($normalized, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    private function canonicalizeValue(mixed $value): mixed
    {
        if (is_array($value)) {
            return array_map(fn ($item) => $this->canonicalizeValue($item), $value);
        }

        if (is_object($value)) {
            $fields = get_object_vars($value);
            ksort($fields, SORT_STRING);
            $normalized = new \stdClass;
            foreach ($fields as $key => $item) {
                $normalized->{$key} = $this->canonicalizeValue($item);
            }

            return $normalized;
        }

        if (is_float($value) && floor($value) === $value) {
            return (int) $value;
        }

        return $value;
    }
}
