<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<\Database\Factories\UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'firstname',
        'lastname',
        'username',
        'email',
        'password',
        'transaction_pin',
        'biometric_enabled',
        'phone',
        'wallet_id',
        'qr_nonce',
        // role and account_status are set only on purpose (forceFill), never from a request.
        'country_code',
        'address',
        'city',
        'state',
        'zip',
        'gender',
        'date_of_birth',
        'terms_accepted_at',
        'terms_version',
        'privacy_accepted_at',
        'privacy_version',
        'profile_photo_path',
        'last_login_at',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'transaction_pin',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'transaction_pin' => 'hashed',
            'biometric_enabled' => 'boolean',
            'last_login_at' => 'datetime',
            'date_of_birth' => 'date:Y-m-d',
            'terms_accepted_at' => 'datetime',
            'privacy_accepted_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (User $user): void {
            $username = trim((string) $user->username);
            $user->username = $username !== '' ? strtolower(ltrim($username, '@')) : null;
        });
    }

    /** @return HasOne<Wallet, $this> */
    public function wallet(): HasOne
    {
        return $this->hasOne(Wallet::class);
    }

    /** @return HasMany<Wallet, $this> */
    public function wallets(): HasMany
    {
        return $this->hasMany(Wallet::class);
    }

    /** @return HasMany<Transaction, $this> */
    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    /** @return HasMany<KycSubmission, $this> */
    public function kycSubmissions(): HasMany
    {
        return $this->hasMany(KycSubmission::class);
    }

    /** @return HasMany<KycSubmission, $this> */
    public function reviewedKycSubmissions(): HasMany
    {
        return $this->hasMany(KycSubmission::class, 'reviewed_by');
    }

    /** @return HasMany<AddMoneyIntent, $this> */
    public function addMoneyIntents(): HasMany
    {
        return $this->hasMany(AddMoneyIntent::class);
    }

    /** @return HasMany<RequestMoney, $this> */
    public function requestMoneys(): HasMany
    {
        return $this->hasMany(RequestMoney::class, 'requester_id');
    }

    /** @return HasMany<RequestMoney, $this> */
    public function receivedRequestMoneys(): HasMany
    {
        return $this->hasMany(RequestMoney::class, 'recipient_user_id');
    }

    /** @return HasMany<RecipientFavorite, $this> */
    public function recipientFavorites(): HasMany
    {
        return $this->hasMany(RecipientFavorite::class);
    }

    /** @return HasMany<RecipientFavorite, $this> */
    public function favoredByUsers(): HasMany
    {
        return $this->hasMany(RecipientFavorite::class, 'recipient_user_id');
    }

    /** @return HasMany<UserBankAccount, $this> */
    public function bankAccounts(): HasMany
    {
        return $this->hasMany(UserBankAccount::class);
    }

    /** @return HasMany<BankBeneficiary, $this> */
    public function bankBeneficiaries(): HasMany
    {
        return $this->hasMany(BankBeneficiary::class);
    }

    /** @return HasOne<UserNotificationSetting, $this> */
    public function notificationSetting(): HasOne
    {
        return $this->hasOne(UserNotificationSetting::class);
    }

    /** @return HasOne<UserAppPreference, $this> */
    public function appPreference(): HasOne
    {
        return $this->hasOne(UserAppPreference::class);
    }

    /** @return HasOne<UserPrivacyPreference, $this> */
    public function privacyPreference(): HasOne
    {
        return $this->hasOne(UserPrivacyPreference::class);
    }

    /** @return HasOne<UserSecuritySetting, $this> */
    public function securitySetting(): HasOne
    {
        return $this->hasOne(UserSecuritySetting::class);
    }

    /** @return HasMany<UserNotification, $this> */
    public function notifications(): HasMany
    {
        return $this->hasMany(UserNotification::class);
    }

    /** @return HasMany<UserDeviceToken, $this> */
    public function deviceTokens(): HasMany
    {
        return $this->hasMany(UserDeviceToken::class);
    }

    /** @return HasMany<RewardEvent, $this> */
    public function rewardEvents(): HasMany
    {
        return $this->hasMany(RewardEvent::class);
    }

    /** @return HasMany<VirtualCard, $this> */
    public function virtualCards(): HasMany
    {
        return $this->hasMany(VirtualCard::class);
    }

    /** @return HasMany<VirtualCardTransaction, $this> */
    public function virtualCardTransactions(): HasMany
    {
        return $this->hasMany(VirtualCardTransaction::class);
    }

    /** @return HasMany<SupportTicket, $this> */
    public function supportTickets(): HasMany
    {
        return $this->hasMany(SupportTicket::class);
    }

    /** @return HasMany<SupportTicketReply, $this> */
    public function supportTicketReplies(): HasMany
    {
        return $this->hasMany(SupportTicketReply::class);
    }

    /** @return HasMany<SupportTicketAttachment, $this> */
    public function supportTicketAttachments(): HasMany
    {
        return $this->hasMany(SupportTicketAttachment::class);
    }

    /** @return HasMany<TrustedDevice, $this> */
    public function trustedDevices(): HasMany
    {
        return $this->hasMany(TrustedDevice::class);
    }
}
