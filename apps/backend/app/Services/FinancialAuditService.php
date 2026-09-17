<?php

namespace App\Services;

use App\Models\FinancialOperationAudit;
use Illuminate\Database\Eloquent\Model;

class FinancialAuditService
{
    public function record(Model $model, string $action): void
    {
        if ($action === 'updated' && ! $this->hasMeaningfulChanges($model)) {
            return;
        }

        FinancialOperationAudit::query()->create([
            'user_id' => $this->extractUserId($model),
            'transaction_id' => $this->extractTransactionId($model),
            'entity_type' => $model::class,
            'entity_id' => (string) $model->getKey(),
            'reference' => $this->extractReference($model),
            'action' => $action,
            'status_before' => $this->extractStatusBefore($model, $action),
            'status_after' => $this->extractStatusAfter($model, $action),
            'actor_type' => $this->actorType(),
            'actor_id' => $this->actorId(),
            'payload' => $this->payload($model, $action),
            'occurred_at' => now(),
        ]);
    }

    private function hasMeaningfulChanges(Model $model): bool
    {
        $changes = collect(array_keys($model->getChanges()))
            ->reject(fn (string $key): bool => in_array($key, ['updated_at'], true))
            ->values();

        return $changes->isNotEmpty();
    }

    private function extractUserId(Model $model): ?int
    {
        $value = $model->getAttribute('user_id');

        return is_numeric($value) ? (int) $value : null;
    }

    private function extractTransactionId(Model $model): ?int
    {
        $value = $model->getAttribute('transaction_id');

        return is_numeric($value) ? (int) $value : null;
    }

    private function extractReference(Model $model): ?string
    {
        foreach (['reference', 'tx_ref'] as $attribute) {
            $value = $model->getAttribute($attribute);
            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
        }

        return null;
    }

    private function extractStatusBefore(Model $model, string $action): ?string
    {
        if ($action === 'created') {
            return null;
        }

        $original = $model->getOriginal('status');

        return is_string($original) && trim($original) !== '' ? trim($original) : null;
    }

    private function extractStatusAfter(Model $model, string $action): ?string
    {
        if ($action === 'deleted') {
            return null;
        }

        $status = $model->getAttribute('status');

        return is_string($status) && trim($status) !== '' ? trim($status) : null;
    }

    private function actorType(): string
    {
        if (auth()->check()) {
            return 'user';
        }

        return app()->runningInConsole() ? 'system' : 'service';
    }

    private function actorId(): ?string
    {
        if (auth()->check()) {
            return (string) auth()->id();
        }

        if (app()->runningInConsole()) {
            return 'console';
        }

        return null;
    }

    private function payload(Model $model, string $action): array
    {
        $changes = $model->getChanges();
        unset($changes['updated_at']);

        return [
            'entity' => class_basename($model),
            'action' => $action,
            'changes' => $this->sanitizeArray($changes),
            'original' => $action === 'created' ? [] : $this->sanitizeArray($model->getOriginal()),
            'attributes' => $action === 'deleted'
                ? $this->sanitizeArray($model->getOriginal())
                : $this->sanitizeArray($model->getAttributes()),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function sanitizeArray(array $payload): array
    {
        $sanitized = [];

        foreach ($payload as $key => $value) {
            $sanitized[(string) $key] = $this->sanitizeValue((string) $key, $value);
        }

        return $sanitized;
    }

    private function sanitizeValue(string $key, mixed $value): mixed
    {
        if (is_array($value)) {
            return $this->sanitizeArray($value);
        }

        if (! is_scalar($value) && $value !== null) {
            return $value;
        }

        $normalizedKey = strtolower($key);

        if ($this->matchesAny($normalizedKey, ['pin', 'password', 'secret', 'token', 'api_key', 'api_key', 'private_key', 'cvv'])) {
            return '[redacted]';
        }

        if ($value === null || $value === '') {
            return $value;
        }

        $stringValue = (string) $value;

        if ($this->matchesAny($normalizedKey, ['email'])) {
            return $this->maskEmail($stringValue);
        }

        if ($this->matchesAny($normalizedKey, ['mobile', 'phone', 'account', 'iban', 'swift', 'routing', 'identifier', 'address'])) {
            return $this->maskStructuredValue($stringValue);
        }

        return $value;
    }

    /**
     * @param  list<string>  $patterns
     */
    private function matchesAny(string $key, array $patterns): bool
    {
        foreach ($patterns as $pattern) {
            if (str_contains($key, $pattern)) {
                return true;
            }
        }

        return false;
    }

    private function maskEmail(string $value): string
    {
        if (! str_contains($value, '@')) {
            return $this->maskStructuredValue($value);
        }

        [$local, $domain] = explode('@', $value, 2);
        $visible = substr($local, 0, min(2, strlen($local)));
        $maskedLocal = $visible.str_repeat('*', max(strlen($local) - strlen($visible), 0));

        return sprintf('%s@%s|fp:%s', $maskedLocal, $domain, substr(sha1($value), 0, 12));
    }

    private function maskStructuredValue(string $value): string
    {
        $trimmed = trim($value);
        if ($trimmed === '') {
            return $trimmed;
        }

        $lastVisible = substr($trimmed, -4);
        $masked = str_repeat('*', max(strlen($trimmed) - 4, 0)).$lastVisible;

        return sprintf('%s|fp:%s', $masked, substr(sha1($trimmed), 0, 12));
    }
}
