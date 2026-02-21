<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SuppressionList extends Model
{
    protected $table = 'suppression_list';

    protected $fillable = [
        'email',
        'domain',
        'type',
        'reason',
        'notes',
        'added_by',
        'suppressed_at',
    ];

    protected $casts = [
        'suppressed_at' => 'datetime',
    ];

    public function addedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'added_by');
    }

    /**
     * Check if an email is suppressed (global)
     */
    public static function isEmailSuppressed(string $email): bool
    {
        $domain = self::extractDomain($email);

        return self::query()
            ->where(function ($q) use ($email, $domain) {
                $q->where(function ($subQ) use ($email) {
                    $subQ->where('type', 'email')
                        ->where('email', $email);
                })
                ->orWhere(function ($subQ) use ($domain) {
                    $subQ->where('type', 'domain')
                        ->where('domain', $domain);
                });
            })
            ->exists();
    }

    /**
     * Add an email to the suppression list
     */
    public static function suppressEmail(
        string $email,
        string $reason = 'manual',
        ?int $userId = null,
        ?string $notes = null
    ): self {
        return self::updateOrCreate(
            [
                'email' => $email,
            ],
            [
                'type' => 'email',
                'reason' => $reason,
                'notes' => $notes,
                'added_by' => $userId,
                'suppressed_at' => now(),
            ]
        );
    }

    /**
     * Add a domain to the suppression list
     */
    public static function suppressDomain(
        string $domain,
        string $reason = 'manual',
        ?int $userId = null,
        ?string $notes = null
    ): self {
        return self::updateOrCreate(
            [
                'domain' => $domain,
            ],
            [
                'type' => 'domain',
                'reason' => $reason,
                'notes' => $notes,
                'added_by' => $userId,
                'suppressed_at' => now(),
            ]
        );
    }

    /**
     * Extract domain from email address
     */
    private static function extractDomain(string $email): string
    {
        $parts = explode('@', $email);
        return $parts[1] ?? '';
    }
}
