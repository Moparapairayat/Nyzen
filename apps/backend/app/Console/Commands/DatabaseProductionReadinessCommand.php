<?php

namespace App\Console\Commands;

use App\Services\DatabaseProductionReadinessService;
use Illuminate\Console\Command;

class DatabaseProductionReadinessCommand extends Command
{
    protected $signature = 'db:production-readiness {--json : Output the readiness report as JSON}';

    protected $description = 'Run launch-grade database readiness checks for the user app.';

    public function handle(DatabaseProductionReadinessService $readiness): int
    {
        $report = $readiness->assess();

        if ((bool) $this->option('json')) {
            $this->line(json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

            return $report['passed'] ? self::SUCCESS : self::FAILURE;
        }

        $status = $report['passed'] ? 'PASS' : 'FAIL';
        $color = $report['passed'] ? 'info' : 'error';
        $this->{$color}(sprintf('Database production readiness: %s', $status));
        $this->line('Checked at: '.$report['checked_at']);
        $this->newLine();

        $this->table(
            ['Metric', 'Value'],
            [
                ['Blockers', (string) ($report['summary']['blocker_count'] ?? 0)],
                ['Warnings', (string) ($report['summary']['warning_count'] ?? 0)],
                ['Pending migrations', (string) ($report['summary']['pending_migrations'] ?? 0)],
                ['Open reconciliation issues', (string) ($report['summary']['open_reconciliation_issues'] ?? 0)],
                ['Missing operational rows', (string) ($report['summary']['missing_operational_rows'] ?? 0)],
                ['Orphan operational rows', (string) ($report['summary']['orphan_operational_rows'] ?? 0)],
                ['PII gap rows', (string) ($report['summary']['pii_gap_rows_total'] ?? 0)],
            ],
        );

        $this->newLine();
        foreach (($report['sections'] ?? []) as $section => $metrics) {
            $rows = collect($metrics)
                ->map(function ($value, $key): array {
                    if (is_array($value)) {
                        $encoded = json_encode($value, JSON_UNESCAPED_SLASHES);

                        return [(string) $key, $encoded === false ? '[unserializable]' : $encoded];
                    }

                    return [(string) $key, (string) $value];
                })
                ->values()
                ->all();

            $this->line(strtoupper($section));
            $this->table(['Key', 'Value'], $rows);
            $this->newLine();
        }

        if (($report['blockers'] ?? []) !== []) {
            $this->error('Blockers');
            foreach ($report['blockers'] as $blocker) {
                $this->line(sprintf(
                    '- [%s] %s %s',
                    $blocker['code'] ?? 'unknown',
                    $blocker['message'] ?? 'Unknown blocker',
                    isset($blocker['context']) ? json_encode($blocker['context'], JSON_UNESCAPED_SLASHES) : '',
                ));
            }
            $this->newLine();
        }

        if (($report['warnings'] ?? []) !== []) {
            $this->warn('Warnings');
            foreach ($report['warnings'] as $warning) {
                $this->line(sprintf(
                    '- [%s] %s %s',
                    $warning['code'] ?? 'unknown',
                    $warning['message'] ?? 'Unknown warning',
                    isset($warning['context']) ? json_encode($warning['context'], JSON_UNESCAPED_SLASHES) : '',
                ));
            }
            $this->newLine();
        }

        return $report['passed'] ? self::SUCCESS : self::FAILURE;
    }
}
