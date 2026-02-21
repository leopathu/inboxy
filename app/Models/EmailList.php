<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class EmailList extends Model
{
    protected $table = 'lists';

    protected $fillable = [
        'brand_id',
        'name',
        'optin_type',
        'thank_you_enabled',
        'thank_you_subject',
        'thank_you_message',
        'confirmation_subject',
        'confirmation_message',
        'unsubscribe_enabled',
        'goodbye_subject',
        'goodbye_message',
    ];

    protected $casts = [
        'thank_you_enabled' => 'boolean',
        'unsubscribe_enabled' => 'boolean',
    ];

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }

    public function subscribers(): HasMany
    {
        return $this->hasMany(Subscriber::class, 'list_id');
    }

    public function customFields(): HasMany
    {
        return $this->hasMany(ListCustomField::class, 'list_id')->orderBy('field_order');
    }

    // Accessor methods for counts
    public function getActiveCountAttribute(): int
    {
        return $this->subscribers()->where('status', 'active')->count();
    }

    public function getUnsubscribedCountAttribute(): int
    {
        return $this->subscribers()->where('status', 'unsubscribed')->count();
    }

    public function getBouncedCountAttribute(): int
    {
        return $this->subscribers()->where('status', 'bounced')->count();
    }
}