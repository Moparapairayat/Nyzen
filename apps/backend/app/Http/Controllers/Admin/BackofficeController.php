<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AppFaq;
use App\Models\AppModuleSetting;
use App\Models\AppPolicy;
use App\Models\BillPayment;
use App\Models\Country;
use App\Models\GiftCardOrder;
use App\Models\HomeScreenSetting;
use App\Models\ProviderSetting;
use App\Models\ServiceCatalogItem;
use App\Models\SupportTicket;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserNotification;
use App\Models\VirtualCard;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

class BackofficeController extends Controller
{
    public function people(Request $request, string $role = 'user', string $bucket = 'all'): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'bucket' => strtolower(trim($bucket)),
            'role' => strtolower(trim($role)),
        ];

        $query = User::query()
            ->with('wallet')
            ->latest('id');

        if ($filters['role'] !== 'all') {
            $query->whereRaw('LOWER(COALESCE(role, \"user\")) = ?', [$filters['role']]);
        }

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('name', 'like', "%{$needle}%")
                    ->orWhere('firstname', 'like', "%{$needle}%")
                    ->orWhere('lastname', 'like', "%{$needle}%")
                    ->orWhere('username', 'like', "%{$needle}%")
                    ->orWhere('email', 'like', "%{$needle}%")
                    ->orWhere('phone', 'like', "%{$needle}%");
            });
        }

        $pendingStatuses = ['pending', 'submitted', 'processing', 'review'];
        $approvedStatuses = ['approved', 'verified', 'success'];

        switch ($filters['bucket']) {
            case 'active':
                $query->where(function (Builder $builder): void {
                    $builder->whereNull('account_status')
                        ->orWhereRaw('LOWER(account_status) = ?', ['active']);
                });
                break;
            case 'banned':
                $query->where(function (Builder $builder): void {
                    $builder
                        ->orWhereRaw('LOWER(COALESCE(account_status, \"\")) = ?', ['banned'])
                        ->orWhereRaw('LOWER(COALESCE(account_status, \"\")) = ?', ['blocked'])
                        ->orWhereRaw('LOWER(COALESCE(account_status, \"\")) = ?', ['suspended']);
                });
                break;
            case 'deleted':
                $query->whereRaw('LOWER(COALESCE(account_status, \"\")) = ?', ['deleted']);
                break;
            case 'email.unverified':
                $query->whereNull('email_verified_at');
                break;
            case 'mobile.unverified':
                $query->where(function (Builder $builder): void {
                    $builder->whereNull('phone')->orWhere('phone', '');
                });
                break;
            case 'kyc.pending':
                $query->whereHas('kycSubmissions', function (Builder $builder) use ($pendingStatuses): void {
                    $builder->where(function (Builder $statusBuilder) use ($pendingStatuses): void {
                        foreach ($pendingStatuses as $status) {
                            $statusBuilder->orWhereRaw('LOWER(status) = ?', [$status]);
                        }
                    });
                });
                break;
            case 'kyc.unverified':
                $query->whereDoesntHave('kycSubmissions', function (Builder $builder) use ($approvedStatuses): void {
                    $builder->where(function (Builder $statusBuilder) use ($approvedStatuses): void {
                        foreach ($approvedStatuses as $status) {
                            $statusBuilder->orWhereRaw('LOWER(status) = ?', [$status]);
                        }
                    });
                });
                break;
            case 'with.balance':
                $query->whereHas('wallet', function (Builder $builder): void {
                    $builder->where('balance', '>', 0);
                });
                break;
            default:
                break;
        }

        $titlePrefix = match ($filters['role']) {
            'merchant' => 'Merchants',
            default => 'Users',
        };

        return view('admin.backoffice.people', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => $titlePrefix,
            'subtitle' => ucfirst(str_replace('.', ' ', $filters['bucket'])).' list',
        ]);
    }

    public function peopleNotifications(Request $request, string $role = 'user'): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'role' => strtolower(trim($role)),
        ];

        $query = UserNotification::query()
            ->with('user')
            ->latest('id');

        if ($filters['role'] !== 'all') {
            $query->whereHas('user', function (Builder $builder) use ($filters): void {
                $builder->whereRaw('LOWER(COALESCE(role, \"user\")) = ?', [$filters['role']]);
            });
        }

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('title', 'like', "%{$needle}%")
                    ->orWhere('message', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%")
                            ->orWhere('phone', 'like', "%{$needle}%");
                    });
            });
        }

        return view('admin.backoffice.notifications', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => ucfirst($filters['role']).' Notification',
            'subtitle' => 'Notification history',
        ]);
    }

    public function reportTransactions(Request $request, string $role = 'all'): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
            'role' => strtolower(trim($role)),
        ];

        $query = Transaction::query()->with('user')->latest('id');

        if ($filters['role'] !== 'all') {
            $query->whereHas('user', function (Builder $builder) use ($filters): void {
                $builder->whereRaw('LOWER(COALESCE(role, \"user\")) = ?', [$filters['role']]);
            });
        }

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('tx_ref', 'like', "%{$needle}%")
                    ->orWhere('type', 'like', "%{$needle}%")
                    ->orWhere('description', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%")
                            ->orWhere('phone', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['status'] !== '') {
            $query->whereRaw('LOWER(status) = ?', [$filters['status']]);
        }

        return view('admin.operations.transactions', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => match ($filters['role']) {
                'merchant' => 'Merchant Transaction Report',
                'user' => 'User Transaction Report',
                default => 'All Transaction Report',
            },
            'subtitle' => 'Ledger report',
        ]);
    }

    public function reportNotifications(Request $request, string $role = 'all'): View
    {
        return $this->peopleNotifications($request, $role);
    }

    public function loginHistory(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
        ];

        $query = User::query()
            ->whereNotNull('last_login_at')
            ->latest('last_login_at');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('name', 'like', "%{$needle}%")
                    ->orWhere('username', 'like', "%{$needle}%")
                    ->orWhere('email', 'like', "%{$needle}%")
                    ->orWhere('phone', 'like', "%{$needle}%");
            });
        }

        return view('admin.backoffice.people', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => ['q' => $filters['q'], 'bucket' => 'all', 'role' => 'all'],
            'title' => 'Login History',
            'subtitle' => 'Recent user login activity',
        ]);
    }

    public function tickets(Request $request, string $role = 'user', string $bucket = 'all'): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'role' => strtolower(trim($role)),
            'bucket' => strtolower(trim($bucket)),
        ];

        $query = SupportTicket::query()
            ->with('user')
            ->latest('id');

        if ($filters['role'] !== 'all') {
            $query->whereHas('user', function (Builder $builder) use ($filters): void {
                $builder->whereRaw('LOWER(COALESCE(role, \"user\")) = ?', [$filters['role']]);
            });
        }

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('ticket', 'like', "%{$needle}%")
                    ->orWhere('subject', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['bucket'] === 'pending') {
            $query->where(function (Builder $builder): void {
                $builder->orWhereRaw('LOWER(status) = ?', ['open'])
                    ->orWhereRaw('LOWER(status) = ?', ['pending']);
            });
        } elseif ($filters['bucket'] === 'answered') {
            $query->whereRaw('LOWER(status) = ?', ['answered']);
        } elseif ($filters['bucket'] === 'closed') {
            $query->whereRaw('LOWER(status) = ?', ['closed']);
        }

        return view('admin.backoffice.tickets', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => ucfirst($filters['role']).' Ticket',
            'subtitle' => ucfirst($filters['bucket']).' support tickets',
        ]);
    }

    public function virtualCards(Request $request): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = VirtualCard::query()->with('user')->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('name', 'like', "%{$needle}%")
                    ->orWhere('holder_name', 'like', "%{$needle}%")
                    ->orWhere('provider_card_id', 'like', "%{$needle}%")
                    ->orWhere('last4', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['status'] !== '') {
            $query->whereRaw('LOWER(status) = ?', [$filters['status']]);
        }

        return view('admin.backoffice.virtual_cards', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
            'title' => 'All Card',
            'subtitle' => 'Virtual card records',
        ]);
    }

    public function virtualCardProvider(): View
    {
        $provider = ProviderSetting::resolve();
        $items = collect([
            'Virtual Card Provider' => $provider?->virtual_card_provider ?? '-',
            'Strowallet Enabled' => $provider?->strowallet_enabled ? 'Yes' : 'No',
            'Strowallet Mode' => $provider?->strowallet_mode ?? '-',
            'Strowallet Base URL' => $provider?->strowallet_base_url ?? '-',
            'Card Type' => $provider?->strowallet_card_type ?? '-',
            'Timeout (seconds)' => (string) ($provider?->strowallet_timeout_seconds ?? '-'),
        ]);

        return view('admin.backoffice.key_values', [
            'title' => 'Provider Configuration',
            'subtitle' => 'Virtual card provider settings',
            'items' => $items,
        ]);
    }

    public function withdrawals(Request $request, string $role = 'user', string $bucket = 'all'): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim($bucket)),
            'role' => strtolower(trim($role)),
        ];

        $query = Transaction::query()
            ->with('user')
            ->where(function (Builder $builder): void {
                $builder
                    ->where('type', 'like', '%withdraw%')
                    ->orWhere('description', 'like', '%withdraw%');
            })
            ->latest('id');

        if ($filters['role'] !== 'all') {
            $query->whereHas('user', function (Builder $builder) use ($filters): void {
                $builder->whereRaw('LOWER(COALESCE(role, \"user\")) = ?', [$filters['role']]);
            });
        }

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('tx_ref', 'like', "%{$needle}%")
                    ->orWhere('description', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['status'] === 'pending') {
            $query->where(function (Builder $builder): void {
                $builder->orWhereRaw('LOWER(status) = ?', ['pending'])
                    ->orWhereRaw('LOWER(status) = ?', ['processing']);
            });
        } elseif ($filters['status'] === 'approved') {
            $query->where(function (Builder $builder): void {
                $builder->orWhereRaw('LOWER(status) = ?', ['approved'])
                    ->orWhereRaw('LOWER(status) = ?', ['success'])
                    ->orWhereRaw('LOWER(status) = ?', ['successful'])
                    ->orWhereRaw('LOWER(status) = ?', ['completed']);
            });
        } elseif ($filters['status'] === 'rejected') {
            $query->where(function (Builder $builder): void {
                $builder->orWhereRaw('LOWER(status) = ?', ['rejected'])
                    ->orWhereRaw('LOWER(status) = ?', ['failed'])
                    ->orWhereRaw('LOWER(status) = ?', ['cancelled'])
                    ->orWhereRaw('LOWER(status) = ?', ['canceled']);
            });
        }

        return view('admin.operations.transactions', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => ['q' => $filters['q'], 'status' => $filters['status']],
            'title' => $filters['role'] === 'merchant' ? 'Merchant Withdrawals' : 'User Withdrawals',
            'subtitle' => ucfirst($filters['status']).' withdrawal requests',
        ]);
    }

    public function bankTransfers(Request $request, string $bucket = 'all'): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim($bucket)),
        ];

        $query = Transaction::query()
            ->with('user')
            ->where(function (Builder $builder): void {
                $builder
                    ->where('type', 'like', '%bank_transfer%')
                    ->orWhere('description', 'like', '%bank transfer%');
            })
            ->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('tx_ref', 'like', "%{$needle}%")
                    ->orWhere('description', 'like', "%{$needle}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($needle): void {
                        $userQuery
                            ->where('name', 'like', "%{$needle}%")
                            ->orWhere('username', 'like', "%{$needle}%")
                            ->orWhere('email', 'like', "%{$needle}%");
                    });
            });
        }

        if ($filters['status'] === 'pending') {
            $query->where(function (Builder $builder): void {
                $builder->orWhereRaw('LOWER(status) = ?', ['pending'])
                    ->orWhereRaw('LOWER(status) = ?', ['processing']);
            });
        } elseif ($filters['status'] === 'approved') {
            $query->where(function (Builder $builder): void {
                $builder->orWhereRaw('LOWER(status) = ?', ['approved'])
                    ->orWhereRaw('LOWER(status) = ?', ['success'])
                    ->orWhereRaw('LOWER(status) = ?', ['successful'])
                    ->orWhereRaw('LOWER(status) = ?', ['completed']);
            });
        } elseif ($filters['status'] === 'rejected') {
            $query->where(function (Builder $builder): void {
                $builder->orWhereRaw('LOWER(status) = ?', ['rejected'])
                    ->orWhereRaw('LOWER(status) = ?', ['failed'])
                    ->orWhereRaw('LOWER(status) = ?', ['cancelled'])
                    ->orWhereRaw('LOWER(status) = ?', ['canceled']);
            });
        }

        return view('admin.operations.transactions', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => ['q' => $filters['q'], 'status' => $filters['status']],
            'title' => 'Bank Transfer',
            'subtitle' => ucfirst($filters['status']).' bank transfers',
        ]);
    }

    public function countriesList(Request $request, string $title, string $subtitle): View
    {
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = Country::query()
            ->orderBy('sort_order')
            ->orderBy('name');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('name', 'like', "%{$needle}%")
                    ->orWhere('code', 'like', "%{$needle}%")
                    ->orWhere('dial_code', 'like', "%{$needle}%");
            });
        }

        if ($filters['status'] === 'active') {
            $query->where('is_active', true);
        } elseif ($filters['status'] === 'inactive') {
            $query->where('is_active', false);
        }

        return view('admin.backoffice.countries_manage', [
            'title' => $title,
            'subtitle' => $subtitle,
            'rows' => $query->paginate(30)->withQueryString(),
            'filters' => $filters,
        ]);
    }

    public function categoriesList(string $module = 'bill'): View
    {
        $headers = ['Category', 'Total'];
        if ($module === 'gift') {
            $rows = GiftCardOrder::query()
                ->selectRaw('COALESCE(category_name, \"Uncategorized\") as category, COUNT(*) as total')
                ->groupBy('category')
                ->orderByDesc('total')
                ->get();

            $title = 'Manage Categories';
            $subtitle = 'Gift card categories';
        } else {
            $rows = BillPayment::query()
                ->selectRaw('COALESCE(category, \"Uncategorized\") as category, COUNT(*) as total')
                ->groupBy('category')
                ->orderByDesc('total')
                ->get();

            $title = 'Manage Categories';
            $subtitle = 'Utility bill categories';
        }

        $items = $rows->map(fn ($row): array => ['Category' => $row->category, 'Total' => (string) $row->total]);

        return view('admin.backoffice.simple_list', compact('title', 'subtitle', 'headers', 'items'));
    }

    public function serviceCatalogManage(
        Request $request,
        string $module,
        string $category,
        string $title,
        string $subtitle,
    ): View {
        $module = strtolower(trim($module));
        $category = strtolower(trim($category));
        $filters = [
            'q' => trim((string) $request->string('q')),
            'status' => strtolower(trim((string) $request->string('status'))),
        ];

        $query = ServiceCatalogItem::query()
            ->where('module', $module)
            ->where('category', $category)
            ->orderBy('sort_order')
            ->orderBy('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('code', 'like', "%{$needle}%")
                    ->orWhere('title', 'like', "%{$needle}%")
                    ->orWhere('subtitle', 'like', "%{$needle}%");
            });
        }

        if ($filters['status'] === 'active') {
            $query->where('is_active', true);
        } elseif ($filters['status'] === 'inactive') {
            $query->where('is_active', false);
        }

        return view('admin.backoffice.service_catalog_manage', [
            'title' => $title,
            'subtitle' => $subtitle,
            'module' => $module,
            'category' => $category,
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => $filters,
        ]);
    }

    public function storeServiceCatalog(Request $request, string $module, string $category): RedirectResponse
    {
        $module = strtolower(trim($module));
        $category = strtolower(trim($category));
        $data = $this->validateServiceCatalogPayload($request, $module, $category);
        $meta = $this->decodeMetaJson((string) ($data['meta_json'] ?? ''));
        if ($meta === null) {
            return back()->withErrors(['meta_json' => 'Meta JSON is invalid.'])->withInput();
        }

        ServiceCatalogItem::query()->create([
            'module' => $module,
            'category' => $category,
            'code' => strtoupper($data['code']),
            'title' => $data['title'],
            'subtitle' => $data['subtitle'] ?: null,
            'sort_order' => (int) $data['sort_order'],
            'is_active' => $request->boolean('is_active'),
            'meta' => $meta,
        ]);

        return back()->with('status', 'Catalog item added successfully.');
    }

    public function updateServiceCatalog(Request $request, ServiceCatalogItem $item): RedirectResponse
    {
        $module = strtolower(trim((string) $request->input('module')));
        $category = strtolower(trim((string) $request->input('category')));

        if ($module === '' || $category === '' || $item->module !== $module || $item->category !== $category) {
            return back()->with('status', 'Invalid catalog context.');
        }

        $data = $this->validateServiceCatalogPayload($request, $module, $category, $item->id);
        $meta = $this->decodeMetaJson((string) ($data['meta_json'] ?? ''));
        if ($meta === null) {
            return back()->withErrors(['meta_json' => 'Meta JSON is invalid.'])->withInput();
        }

        $item->fill([
            'code' => strtoupper($data['code']),
            'title' => $data['title'],
            'subtitle' => $data['subtitle'] ?: null,
            'sort_order' => (int) $data['sort_order'],
            'is_active' => $request->boolean('is_active'),
            'meta' => $meta,
        ])->save();

        return back()->with('status', 'Catalog item updated successfully.');
    }

    public function deleteServiceCatalog(Request $request, ServiceCatalogItem $item): RedirectResponse
    {
        $module = strtolower(trim((string) $request->input('module')));
        $category = strtolower(trim((string) $request->input('category')));
        if ($module !== '' && $category !== '' && ($item->module !== $module || $item->category !== $category)) {
            return back()->with('status', 'Invalid catalog context.');
        }

        $item->delete();

        return back()->with('status', 'Catalog item deleted successfully.');
    }

    public function bannerList(): View
    {
        $setting = HomeScreenSetting::current();
        $rows = collect((array) $setting->banners)
            ->filter(fn ($row): bool => is_array($row))
            ->values();

        return view('admin.backoffice.banner_manage', [
            'title' => 'Promotional Banner',
            'subtitle' => 'Home banner configuration',
            'rows' => $rows,
        ]);
    }

    public function storeBanner(Request $request): RedirectResponse
    {
        $payload = $this->validateBannerPayload($request);
        $setting = HomeScreenSetting::current();
        $rows = collect((array) $setting->banners)
            ->filter(fn ($row): bool => is_array($row))
            ->values();

        $rows->push($payload);
        $setting->banners = $rows->all();
        $setting->save();

        return back()->with('status', 'Banner added successfully.');
    }

    public function updateBanner(Request $request, int $index): RedirectResponse
    {
        $payload = $this->validateBannerPayload($request);
        $setting = HomeScreenSetting::current();
        $rows = collect((array) $setting->banners)
            ->filter(fn ($row): bool => is_array($row))
            ->values();

        if (! $rows->has($index)) {
            return back()->with('status', 'Banner row not found.');
        }

        $rows[$index] = $payload;
        $setting->banners = $rows->values()->all();
        $setting->save();

        return back()->with('status', 'Banner updated successfully.');
    }

    public function deleteBanner(int $index): RedirectResponse
    {
        $setting = HomeScreenSetting::current();
        $rows = collect((array) $setting->banners)
            ->filter(fn ($row): bool => is_array($row))
            ->values();

        if (! $rows->has($index)) {
            return back()->with('status', 'Banner row not found.');
        }

        $rows->forget($index);
        $setting->banners = $rows->values()->all();
        $setting->save();

        return back()->with('status', 'Banner removed successfully.');
    }

    public function apiSetting(): View
    {
        $provider = ProviderSetting::resolve();

        return view('admin.backoffice.api_setting', [
            'title' => 'API Provider Setting',
            'subtitle' => 'Connected providers and mode',
            'provider' => $provider,
        ]);
    }

    public function updateApiSetting(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'didit_enabled' => ['nullable', 'boolean'],
            'didit_environment' => ['required', 'string', 'in:live,sandbox,test,production'],
            'didit_base_url' => ['nullable', 'url', 'max:255'],
            'didit_callback_method' => ['required', 'string', 'in:initiator,redirect'],
            'didit_language' => ['required', 'string', 'in:en,bn'],
            'didit_timeout_seconds' => ['required', 'integer', 'min:5', 'max:120'],
            'didit_workflow_id' => ['nullable', 'string', 'max:120'],
            'didit_callback_url' => ['nullable', 'url', 'max:255'],
            'didit_send_notification_emails' => ['nullable', 'boolean'],

            'strowallet_enabled' => ['nullable', 'boolean'],
            'strowallet_mode' => ['required', 'string', 'in:live,sandbox,test'],
            'strowallet_card_type' => ['required', 'string', 'max:64'],
            'strowallet_base_url' => ['nullable', 'url', 'max:255'],
            'strowallet_timeout_seconds' => ['required', 'integer', 'min:5', 'max:120'],
            'virtual_card_provider' => ['required', 'string', 'max:64'],
            'physical_card_provider' => ['nullable', 'string', 'max:64'],

            'resend_enabled' => ['nullable', 'boolean'],
            'resend_from' => ['nullable', 'string', 'max:255'],
            'resend_url' => ['nullable', 'url', 'max:255'],

            'bkash_enabled' => ['nullable', 'boolean'],
            'bkash_base_url' => ['nullable', 'url', 'max:255'],
            'bkash_timeout_seconds' => ['required', 'integer', 'min:5', 'max:120'],

            'dodo_enabled' => ['nullable', 'boolean'],
            'dodo_use_native_sdk' => ['nullable', 'boolean'],
            'dodo_environment' => ['required', 'string', 'in:live_mode,test_mode,sandbox,live,test,production'],
            'dodo_base_url' => ['nullable', 'url', 'max:255'],
            'dodo_timeout_seconds' => ['required', 'integer', 'min:5', 'max:120'],
            'dodo_add_money_product_id' => ['nullable', 'string', 'max:120'],
            'dodo_payment_methods' => ['nullable', 'string', 'max:255'],

            'reloadly_enabled' => ['nullable', 'boolean'],
            'reloadly_environment' => ['required', 'string', 'in:live,sandbox,test,production'],
            'reloadly_auth_url' => ['nullable', 'url', 'max:255'],
            'reloadly_base_url' => ['nullable', 'url', 'max:255'],
            'reloadly_audience' => ['nullable', 'string', 'max:255'],
            'reloadly_timeout_seconds' => ['required', 'integer', 'min:5', 'max:120'],
            'reloadly_sender_country_code' => ['nullable', 'string', 'max:5'],
            'reloadly_sender_phone' => ['nullable', 'string', 'max:40'],

            'reloadly_giftcards_enabled' => ['nullable', 'boolean'],
            'reloadly_giftcards_environment' => ['required', 'string', 'in:live,sandbox,test,production'],
            'reloadly_giftcards_auth_url' => ['nullable', 'url', 'max:255'],
            'reloadly_giftcards_base_url' => ['nullable', 'url', 'max:255'],
            'reloadly_giftcards_audience' => ['nullable', 'string', 'max:255'],
            'reloadly_giftcards_timeout_seconds' => ['required', 'integer', 'min:5', 'max:120'],

            'circle_enabled' => ['nullable', 'boolean'],
            'circle_base_url' => ['nullable', 'url', 'max:255'],
            'circle_timeout_seconds' => ['required', 'integer', 'min:5', 'max:120'],
            'circle_environment' => ['required', 'string', 'in:live,sandbox,test,production'],
            'circle_wallet_set_id' => ['nullable', 'string', 'max:120'],
            'circle_account_type' => ['required', 'string', 'in:EOA,SCA,eoa,sca'],

            'didit_api_key' => ['nullable', 'string', 'max:500'],
            'didit_webhook_secret' => ['nullable', 'string', 'max:255'],
            'strowallet_public_key' => ['nullable', 'string', 'max:255'],
            'strowallet_secret_key' => ['nullable', 'string', 'max:255'],
            'resend_api_key' => ['nullable', 'string', 'max:4000'],
            'bkash_username' => ['nullable', 'string', 'max:255'],
            'bkash_password' => ['nullable', 'string', 'max:255'],
            'bkash_app_key' => ['nullable', 'string', 'max:255'],
            'bkash_app_secret' => ['nullable', 'string', 'max:255'],
            'dodo_api_key' => ['nullable', 'string', 'max:4000'],
            'dodo_publishable_key' => ['nullable', 'string', 'max:255'],
            'dodo_webhook_secret' => ['nullable', 'string', 'max:255'],
            'reloadly_client_id' => ['nullable', 'string', 'max:255'],
            'reloadly_client_secret' => ['nullable', 'string', 'max:255'],
            'reloadly_giftcards_client_id' => ['nullable', 'string', 'max:255'],
            'reloadly_giftcards_client_secret' => ['nullable', 'string', 'max:255'],
            'circle_api_key' => ['nullable', 'string', 'max:4000'],
            'circle_entity_secret_hex' => ['nullable', 'string', 'max:255'],
        ]);

        $provider = ProviderSetting::current();
        $provider->fill([
            'didit_enabled' => $request->boolean('didit_enabled'),
            'didit_environment' => strtolower((string) $validated['didit_environment']),
            'didit_base_url' => $validated['didit_base_url'] ?: null,
            'didit_callback_method' => strtolower((string) $validated['didit_callback_method']),
            'didit_language' => strtolower((string) $validated['didit_language']),
            'didit_timeout_seconds' => (int) $validated['didit_timeout_seconds'],
            'didit_workflow_id' => $validated['didit_workflow_id'] ?: null,
            'didit_callback_url' => $validated['didit_callback_url'] ?: null,
            'didit_send_notification_emails' => $request->boolean('didit_send_notification_emails'),

            'strowallet_enabled' => $request->boolean('strowallet_enabled'),
            'strowallet_mode' => strtolower((string) $validated['strowallet_mode']),
            'strowallet_card_type' => strtolower((string) $validated['strowallet_card_type']),
            'strowallet_base_url' => $validated['strowallet_base_url'] ?: null,
            'strowallet_timeout_seconds' => (int) $validated['strowallet_timeout_seconds'],
            'virtual_card_provider' => strtolower((string) $validated['virtual_card_provider']),
            'physical_card_provider' => $validated['physical_card_provider'] ? strtolower((string) $validated['physical_card_provider']) : null,

            'resend_enabled' => $request->boolean('resend_enabled'),
            'resend_from' => $validated['resend_from'] ?: null,
            'resend_url' => $validated['resend_url'] ?: null,

            'bkash_enabled' => $request->boolean('bkash_enabled'),
            'bkash_base_url' => $validated['bkash_base_url'] ?: null,
            'bkash_timeout_seconds' => (int) $validated['bkash_timeout_seconds'],

            'dodo_enabled' => $request->boolean('dodo_enabled'),
            'dodo_use_native_sdk' => $request->boolean('dodo_use_native_sdk'),
            'dodo_environment' => strtolower((string) $validated['dodo_environment']),
            'dodo_base_url' => $validated['dodo_base_url'] ?: null,
            'dodo_timeout_seconds' => (int) $validated['dodo_timeout_seconds'],
            'dodo_add_money_product_id' => $validated['dodo_add_money_product_id'] ?: null,
            'dodo_payment_methods' => strtolower(trim((string) ($validated['dodo_payment_methods'] ?? 'credit,debit'))) ?: 'credit,debit',

            'reloadly_enabled' => $request->boolean('reloadly_enabled'),
            'reloadly_environment' => strtolower((string) $validated['reloadly_environment']),
            'reloadly_auth_url' => $validated['reloadly_auth_url'] ?: null,
            'reloadly_base_url' => $validated['reloadly_base_url'] ?: null,
            'reloadly_audience' => $validated['reloadly_audience'] ?: null,
            'reloadly_timeout_seconds' => (int) $validated['reloadly_timeout_seconds'],
            'reloadly_sender_country_code' => strtoupper((string) ($validated['reloadly_sender_country_code'] ?? '')) ?: null,
            'reloadly_sender_phone' => $validated['reloadly_sender_phone'] ?: null,

            'reloadly_giftcards_enabled' => $request->boolean('reloadly_giftcards_enabled'),
            'reloadly_giftcards_environment' => strtolower((string) $validated['reloadly_giftcards_environment']),
            'reloadly_giftcards_auth_url' => $validated['reloadly_giftcards_auth_url'] ?: null,
            'reloadly_giftcards_base_url' => $validated['reloadly_giftcards_base_url'] ?: null,
            'reloadly_giftcards_audience' => $validated['reloadly_giftcards_audience'] ?: null,
            'reloadly_giftcards_timeout_seconds' => (int) $validated['reloadly_giftcards_timeout_seconds'],

            'circle_enabled' => $request->boolean('circle_enabled'),
            'circle_base_url' => $validated['circle_base_url'] ?: null,
            'circle_timeout_seconds' => (int) $validated['circle_timeout_seconds'],
            'circle_environment' => strtolower((string) $validated['circle_environment']),
            'circle_wallet_set_id' => $validated['circle_wallet_set_id'] ?: null,
            'circle_account_type' => strtoupper((string) $validated['circle_account_type']),
        ]);

        foreach ([
            'didit_api_key',
            'didit_webhook_secret',
            'strowallet_public_key',
            'strowallet_secret_key',
            'resend_api_key',
            'bkash_username',
            'bkash_password',
            'bkash_app_key',
            'bkash_app_secret',
            'dodo_api_key',
            'dodo_publishable_key',
            'dodo_webhook_secret',
            'reloadly_client_id',
            'reloadly_client_secret',
            'reloadly_giftcards_client_id',
            'reloadly_giftcards_client_secret',
            'circle_api_key',
            'circle_entity_secret_hex',
        ] as $secretField) {
            if ($request->filled($secretField)) {
                $provider->{$secretField} = trim((string) $validated[$secretField]);
            }
        }

        $provider->save();

        return back()->with('status', 'API provider settings updated successfully.');
    }

    public function moduleSetting(): View
    {
        $module = AppModuleSetting::current();

        return view('admin.backoffice.module_setting', [
            'title' => 'Module Settings',
            'subtitle' => 'Feature switch states',
            'module' => $module,
        ]);
    }

    public function updateModuleSetting(Request $request): RedirectResponse
    {
        $module = AppModuleSetting::current();

        $flags = [
            'maintenance_mode',
            'wallet_enabled',
            'transfer_enabled',
            'payment_enabled',
            'bill_pay_enabled',
            'request_money_enabled',
            'bank_transfer_enabled',
            'benefits_enabled',
            'airtime_enabled',
        ];

        foreach ($flags as $flag) {
            $module->{$flag} = $request->boolean($flag);
        }

        $module->save();

        return back()->with('status', 'Module settings updated successfully.');
    }

    public function languageManage(): View
    {
        $prefs = DB::table('user_app_preferences')
            ->selectRaw('COALESCE(language, \"en\") as language, COUNT(*) as total')
            ->groupBy('language')
            ->orderByDesc('total')
            ->get();

        $headers = ['Language', 'Users'];
        $items = collect($prefs)->map(fn ($row): array => [
            'Language' => strtoupper((string) $row->language),
            'Users' => (string) $row->total,
        ]);

        return view('admin.backoffice.simple_list', [
            'title' => 'Manage Language',
            'subtitle' => 'User language distribution',
            'headers' => $headers,
            'items' => $items,
        ]);
    }

    public function kycType(): View
    {
        $provider = ProviderSetting::resolve();
        $items = collect([
            'Provider' => 'Didit',
            'Didit Enabled' => $provider?->didit_enabled ? 'Yes' : 'No',
            'Environment' => $provider?->didit_environment ?? '-',
            'Callback Method' => $provider?->didit_callback_method ?? '-',
            'Language' => strtoupper((string) ($provider?->didit_language ?? 'en')),
            'Webhook Secret Configured' => ($provider && ! empty($provider->didit_webhook_secret)) ? 'Yes' : 'No',
        ]);

        return view('admin.backoffice.key_values', [
            'title' => 'KYC Settings',
            'subtitle' => 'KYC provider configuration',
            'items' => $items,
        ]);
    }

    public function settingPage(string $key): View
    {
        $pages = [
            'general' => ['General Settings', 'Core app configuration'],
            'brand' => ['Brand Setting', 'Branding and appearance'],
            'system' => ['System Configuration', 'System-level configuration'],
            'cookie' => ['GDPR & Cookies', 'Cookie and privacy settings'],
            'custom-css' => ['Custom CSS', 'Admin custom styling'],
            'notification-email' => ['Email Settings', 'Email provider settings'],
            'notification-global-email' => ['Global Template', 'Global email template'],
            'notification-push' => ['Push Notifications', 'Push notification settings'],
            'notification-sms' => ['SMS Settings', 'SMS provider settings'],
            'notification-templates' => ['Notification Templates', 'Template configuration'],
            'qr-code' => ['QR Code Template', 'QR presentation settings'],
            'robot' => ['Robots.txt', 'Search crawler policy'],
            'sitemap' => ['Sitemap XML', 'Sitemap generation'],
            'seo' => ['Manage SEO', 'SEO metadata settings'],
            'maintenance' => ['Maintenance Mode', 'Platform maintenance switch'],
            'extensions' => ['Manage Extension', 'Extension modules and status'],
            'frontend-sections' => ['Manage Sections', 'Frontend section settings'],
            'frontend-pages' => ['Manage Pages', 'Policy/FAQ content pages'],
            'gateway-automatic' => ['Payment Gateway', 'Gateway integrations overview'],
            'cron' => ['CRON Job Setting', 'Scheduled job settings'],
        ];

        [$title, $subtitle] = $pages[$key] ?? ['Setting', 'Configuration'];

        $extraItems = collect();
        if ($key === 'frontend-pages') {
            $extraItems = collect([
                'Policies' => (string) AppPolicy::query()->count(),
                'FAQs' => (string) AppFaq::query()->count(),
            ]);
        }

        return view('admin.backoffice.key_values', [
            'title' => $title,
            'subtitle' => $subtitle,
            'items' => $extraItems,
        ]);
    }

    public function subscribers(Request $request): View
    {
        $filters = ['q' => trim((string) $request->string('q'))];
        $query = User::query()->whereNotNull('email')->where('email', '!=', '')->latest('id');

        if ($filters['q'] !== '') {
            $needle = $filters['q'];
            $query->where(function (Builder $builder) use ($needle): void {
                $builder
                    ->where('name', 'like', "%{$needle}%")
                    ->orWhere('email', 'like', "%{$needle}%")
                    ->orWhere('username', 'like', "%{$needle}%");
            });
        }

        return view('admin.backoffice.people', [
            'rows' => $query->paginate(20)->withQueryString(),
            'filters' => ['q' => $filters['q'], 'bucket' => 'all', 'role' => 'all'],
            'title' => 'Manage Subscriber',
            'subtitle' => 'Users with email subscriptions',
        ]);
    }

    public function systemInfo(): View
    {
        $items = collect([
            'Laravel Version' => app()->version(),
            'PHP Version' => PHP_VERSION,
            'App Env' => (string) config('app.env'),
            'App Debug' => config('app.debug') ? 'true' : 'false',
            'Timezone' => (string) config('app.timezone'),
            'Memory Limit' => ini_get('memory_limit') ?: '-',
            'Upload Max Filesize' => ini_get('upload_max_filesize') ?: '-',
            'Post Max Size' => ini_get('post_max_size') ?: '-',
        ]);

        return view('admin.backoffice.key_values', [
            'title' => 'Application Information',
            'subtitle' => 'Runtime environment information',
            'items' => $items,
        ]);
    }

    public function bankAccounts(): View
    {
        $headers = ['Bank', 'Currency', 'Accounts'];
        $rows = DB::table('user_bank_accounts')
            ->selectRaw('COALESCE(bank_name, \"Unknown\") as bank_name, COALESCE(currency, \"-\") as currency, COUNT(*) as total')
            ->groupBy('bank_name', 'currency')
            ->orderByDesc('total')
            ->get();

        $items = collect($rows)->map(fn ($row): array => [
            'Bank' => (string) $row->bank_name,
            'Currency' => strtoupper((string) $row->currency),
            'Accounts' => (string) $row->total,
        ]);

        return view('admin.backoffice.simple_list', [
            'title' => 'Manage Bank',
            'subtitle' => 'Bank account distribution',
            'headers' => $headers,
            'items' => $items,
        ]);
    }

    public function operatingCountries(Request $request): View
    {
        return $this->countriesList($request, 'Operating Country', 'Configured operating countries');
    }

    public function updateCountry(Request $request, Country $country): RedirectResponse
    {
        $validated = $request->validate([
            'mobile_number_digit' => ['nullable', 'integer', 'min:4', 'max:15'],
            'sort_order' => ['required', 'integer', 'min:0', 'max:999999'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $country->mobile_number_digit = $validated['mobile_number_digit'] ?? null;
        $country->sort_order = (int) $validated['sort_order'];
        $country->is_active = $request->boolean('is_active');
        $country->save();

        return back()->with('status', "Country updated: {$country->name}");
    }

    private function validateBannerPayload(Request $request): array
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:140'],
            'subtitle' => ['nullable', 'string', 'max:240'],
            'badge' => ['nullable', 'string', 'max:60'],
            'action' => ['nullable', 'string', 'max:120'],
            'color_start' => ['required', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'color_end' => ['required', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        return [
            'title' => trim((string) $validated['title']),
            'subtitle' => trim((string) ($validated['subtitle'] ?? '')),
            'badge' => trim((string) ($validated['badge'] ?? '')),
            'action' => trim((string) ($validated['action'] ?? '')),
            'color_start' => strtoupper(trim((string) $validated['color_start'])),
            'color_end' => strtoupper(trim((string) $validated['color_end'])),
            'is_active' => $request->boolean('is_active'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function validateServiceCatalogPayload(
        Request $request,
        string $module,
        string $category,
        ?int $ignoreId = null,
    ): array {
        $uniqueRule = Rule::unique('service_catalog_items', 'code')
            ->where(fn ($query) => $query->where('module', $module)->where('category', $category));

        if ($ignoreId) {
            $uniqueRule = $uniqueRule->ignore($ignoreId);
        }

        return $request->validate([
            'code' => ['required', 'string', 'max:120', $uniqueRule],
            'title' => ['required', 'string', 'max:160'],
            'subtitle' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['required', 'integer', 'min:0', 'max:999999'],
            'is_active' => ['nullable', 'boolean'],
            'meta_json' => ['nullable', 'string'],
        ]);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function decodeMetaJson(string $raw): ?array
    {
        $json = trim($raw);
        if ($json === '') {
            return [];
        }

        $decoded = json_decode($json, true);
        if (json_last_error() !== JSON_ERROR_NONE || ! is_array($decoded)) {
            return null;
        }

        return $decoded;
    }
}
