<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Campaign extends Model
{
    protected $fillable = [
        'brand_id',
        'subject_line',
        'from_name',
        'from_email',
        'reply_to_email',
        'query_string',
        'attachments',
        'track_opens',
        'track_clicks',
        'save_as_template',
        'message',
        'recipient_lists',
        'total_recipients',
        'status',
        'scheduled_at',
        'sent_at',
        'total_sent',
        'total_opens',
        'total_clicks',
    ];

    protected $casts = [
        'attachments' => 'array',
        'recipient_lists' => 'array',
        'track_opens' => 'boolean',
        'track_clicks' => 'boolean',
        'save_as_template' => 'boolean',
        'scheduled_at' => 'datetime',
        'sent_at' => 'datetime',
    ];

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }
}
