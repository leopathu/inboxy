<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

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
        'total_unsubscribes',
        'total_bounces',
        'total_spam_reports',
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

    public function opens(): HasMany
    {
        return $this->hasMany(CampaignOpen::class);
    }

    public function clicks(): HasMany
    {
        return $this->hasMany(CampaignClick::class);
    }

    public function unsubscribes(): HasMany
    {
        return $this->hasMany(CampaignUnsubscribe::class);
    }

    public function bounces(): HasMany
    {
        return $this->hasMany(CampaignBounce::class);
    }

    public function spamReports(): HasMany
    {
        return $this->hasMany(CampaignSpamReport::class);
    }
}
