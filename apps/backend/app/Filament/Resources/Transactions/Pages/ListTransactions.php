<?php

namespace App\Filament\Resources\Transactions\Pages;

use App\Filament\Resources\Transactions\TransactionResource;
use App\Models\Transaction;
use App\Support\AdminAudit;
use Filament\Actions\Action;
use Filament\Resources\Pages\ListRecords;
use Filament\Support\Icons\Heroicon;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ListTransactions extends ListRecords
{
    protected static string $resource = TransactionResource::class;

    /** At most this many rows in one file, newest first. */
    private const EXPORT_LIMIT = 20000;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('export')
                ->label('Download CSV')
                ->icon(Heroicon::OutlinedArrowDownTray)
                ->color('gray')
                ->visible(fn (): bool => AdminAudit::may('money.queues') || AdminAudit::may('audit.view'))
                ->action(fn (): StreamedResponse => $this->exportCsv()),
        ];
    }

    /** The transactions as filtered on screen, as a spreadsheet; the export itself is written down. */
    public function exportCsv(): StreamedResponse
    {
        $query = $this->getFilteredSortedTableQuery()->with('user:id,name,email')->limit(self::EXPORT_LIMIT);
        $count = (clone $query)->count();
        AdminAudit::record('transactions.export', 'Downloaded '.$count.' transaction'.($count === 1 ? '' : 's').' as CSV', null, [
            'filters' => $this->tableFilters,
            'search' => $this->tableSearch,
        ]);

        return response()->streamDownload(function () use ($query): void {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['When', 'Reference', 'Customer', 'Email', 'Type', 'Direction', 'Amount', 'Fee', 'Net', 'Currency', 'Status']);
            foreach ($query->cursor() as $tx) {
                /** @var Transaction $tx */
                fputcsv($out, array_map(fn ($value): string => self::cell((string) $value), [
                    $tx->created_at?->toDateTimeString(), $tx->tx_ref, $tx->user?->name, $tx->user?->email, $tx->type, $tx->direction,
                    number_format(abs((float) $tx->amount), 2, '.', ''), number_format((float) $tx->fee, 2, '.', ''),
                    number_format((float) $tx->net_amount, 2, '.', ''), $tx->currency, $tx->status,
                ]));
            }
            fclose($out);
        }, 'nyzen-transactions-'.now()->format('Y-m-d-His').'.csv', ['Content-Type' => 'text/csv']);
    }

    /** A cell a spreadsheet won't run as a formula. */
    private static function cell(string $value): string
    {
        return preg_match('/^[=+\-@\t\r]/', $value) ? "'".$value : $value;
    }
}
