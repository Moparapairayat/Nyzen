<?php

namespace App\Filament\Widgets\Concerns;

use App\Support\AdminAudit;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;

/**
 * A number per day over the chosen span (7, 30 or 90 days), every day present even when nothing
 * happened. Only for those who see the money (owner, operations, compliance).
 */
trait DailySeries
{
    public ?string $filter = '30';

    protected ?string $maxHeight = '260px';

    public static function canView(): bool
    {
        return AdminAudit::may('money.queues') || AdminAudit::may('audit.view');
    }

    protected function getFilters(): ?array
    {
        return ['7' => 'Last 7 days', '30' => 'Last 30 days', '90' => 'Last 90 days'];
    }

    protected function days(): int
    {
        return in_array($this->filter, ['7', '30', '90'], true) ? (int) $this->filter : 30;
    }

    /** @return list<string> */
    protected function labels(): array
    {
        $start = now()->subDays($this->days() - 1)->startOfDay();

        return collect(range(0, $this->days() - 1))->map(fn (int $offset): string => $start->copy()->addDays($offset)->format('M j'))->all();
    }

    /**
     * @param  Builder<\Illuminate\Database\Eloquent\Model>  $query
     * @return list<float>
     */
    protected function perDay(Builder $query, string $aggregate = 'COUNT(*)', string $column = 'created_at'): array
    {
        $start = now()->subDays($this->days() - 1)->startOfDay();
        $rows = $query->where($column, '>=', $start)
            ->selectRaw("DATE({$column}) as day, {$aggregate} as total")
            ->groupBy('day')
            ->pluck('total', 'day');

        return collect(range(0, $this->days() - 1))
            ->map(fn (int $offset): float => round((float) ($rows[Carbon::parse($start)->addDays($offset)->toDateString()] ?? 0), 2))
            ->all();
    }
}
