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
        'role',
        'account_status',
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

    public function wallet(): HasOne
    {
        return $this->hasOne(Wallet::class);
    }

    public function wallets(): HasMany
    {
        return $this->hasMany(Wallet::class);
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    public function kycSubmissions(): HasMany
    {
        return $this->hasMany(KycSubmission::class);
    }

    public function reviewedKycSubmissions(): HasMany
    {
        return $this->hasMany(KycSubmission::class, 'reviewed_by');
    }

    public function addMoneyIntents(): HasMany
    {
        return $this->hasMany(AddMoneyIntent::class);
    }

    public function requestMoneys(): HasMany
    {
        return $this->hasMany(RequestMoney::class, 'requester_id');
    }

    public function receivedRequestMoneys(): HasMany
    {
        return $this->hasMany(RequestMoney::class, 'recipient_user_id');
    }

    public function recipientFavorites(): HasMany
    {
        return $this->hasMany(RecipientFavorite::class);
    }

    public function favoredByUsers(): HasMany
    {
        return $this->hasMany(RecipientFavorite::class, 'recipient_user_id');
    }

    public function bankAccounts(): HasMany
    {
        return $this->hasMany(UserBankAccount::class);
    }

    public function bankBeneficiaries(): HasMany
    {
        return $this->hasMany(BankBeneficiary::class);
    }

    public function notificationSetting(): HasOne
    {
        return $this->hasOne(UserNotificationSetting::class);
    }

    public function appPreference(): HasOne
    {
        return $this->hasOne(UserAppPreference::class);
    }

    public function privacyPreference(): HasOne
    {
        return $this->hasOne(UserPrivacyPreference::class);
    }

    public function securitySetting(): HasOne
    {
        return $this->hasOne(UserSecuritySetting::class);
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(UserNotification::class);
    }

    public function deviceTokens(): HasMany
    {
        return $this->hasMany(UserDeviceToken::class);
    }

    public function rewardEvents(): HasMany
    {
        return $this->hasMany(RewardEvent::class);
    }

    public function virtualCards(): HasMany
    {
        return $this->hasMany(VirtualCard::class);
    }

    public function virtualCardTransactions(): HasMany
    {
        return $this->hasMany(VirtualCardTransaction::class);
    }

    public function supportTickets(): HasMany
    {
        return $this->hasMany(SupportTicket::class);
    }

    public function supportTicketReplies(): HasMany
    {
        return $this->hasMany(SupportTicketReply::class);
    }

    public function supportTicketAttachments(): HasMany
    {
        return $this->hasMany(SupportTicketAttachment::class);
    }
}
