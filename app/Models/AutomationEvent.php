<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AutomationEvent extends Model
{
    protected $fillable = [
        'brand_id',
        'event_type',
        'subscriber_id',
        'event_data',
        'status',
        'processed_at',
        'retry_count',
    ];

    protected $casts = [
        'event_data' => 'array',
        'processed_at' => 'datetime',
    ];

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }

    public function subscriber(): BelongsTo
    {
        return $this->belongsTo(Subscriber::class);
    }
}
