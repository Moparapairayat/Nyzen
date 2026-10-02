<?php

namespace App\Filament\Resources\Currencies\Pages;

use App\Filament\Resources\Currencies\CurrencyResource;
use App\Filament\Widgets\FxRatesOverviewWidget;
use App\Services\WalletCurrencyService;
use Filament\Actions\Action;
use Filament\Actions\CreateAction;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ListRecords;
use Filament\Support\Icons\Heroicon;

class ListCurrencies extends ListRecords
{
    protected static string $resource = CurrencyResource::class;

    protected function getHeaderWidgets(): array
    {
        return [
            FxRatesOverviewWidget::class,
        ];
    }

    protected function getHeaderActions(): array
    {
        return [
            Action::make('simulateSwap')
                ->label('Swap Calculator')
                ->icon(Heroicon::OutlinedCalculator)
                ->color('gray')
                ->modalHeading('Currency Swap & Margin Calculator')
                ->modalDescription('Preview how any conversion calculates based on the active mid-market rate and NyZen profit spread.')
                ->form([
                    TextInput::make('amount')
                        ->label('Amount to convert')
                        ->numeric()
                        ->default(100)
                        ->required(),
                    Select::make('from_currency')
                        ->label('From Currency')
                        ->options([
                            'USD' => 'USD ($)',
                            'USDT' => 'USDT (Tether)',
                            'BDT' => 'BDT (৳)',
                            'GBP' => 'GBP (£)',
                            'EUR' => 'EUR (€)',
                        ])
                        ->default('USD')
                        ->required(),
                    Select::make('to_currency')
                        ->label('To Currency')
                        ->options([
                            'BDT' => 'BDT (৳)',
                            'USD' => 'USD ($)',
                            'USDT' => 'USDT (Tether)',
                            'GBP' => 'GBP (£)',
                            'EUR' => 'EUR (€)',
                        ])
                        ->default('BDT')
                        ->required(),
                ])
                ->action(function (array $data): void {
                    $amount = (float) ($data['amount'] ?? 100);
                    $from = (string) ($data['from_currency'] ?? 'USD');
                    $to = (string) ($data['to_currency'] ?? 'BDT');

                    $currencyService = app(WalletCurrencyService::class);
                    $midRate = $currencyService->rate($from, $to);
                    $spreadPercent = (float) config('fx.spread_percent', 0.50);

                    $grossTo = $amount * $midRate;
                    $spread = round($grossTo * ($spreadPercent / 100), 2);
                    $customerGets = round($grossTo - $spread, 2);

                    Notification::make()
                        ->title("Swap Simulation: {$amount} {$from} → {$to}")
                        ->body("Mid-market rate: 1 {$from} = ".number_format($midRate, 4)." {$to}\n"
                            .'Customer receives: '.number_format($customerGets, 2)." {$to}\n"
                            ."NyZen profit spread ({$spreadPercent}%): ".number_format($spread, 2)." {$to}")
                        ->success()
                        ->persistent()
                        ->send();
                }),
            CreateAction::make()->label('Add Currency'),
        ];
    }
}
