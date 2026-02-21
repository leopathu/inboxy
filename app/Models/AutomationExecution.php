<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class AutomationExecution extends Model
{
    protected $fillable = [
        'workflow_id',
        'subscriber_id',
        'current_node_id',
        'status',
        'state_data',
        'started_at',
        'completed_at',
        'next_execution_at',
        'error_message',
        'retry_count',
    ];

    protected $casts = [
        'state_data' => 'array',
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
        'next_execution_at' => 'datetime',
    ];

    public function workflow(): BelongsTo
    {
        return $this->belongsTo(AutomationWorkflow::class, 'workflow_id');
    }

    public function subscriber(): BelongsTo
    {
        return $this->belongsTo(Subscriber::class);
    }

    public function logs(): HasMany
    {
        return $this->hasMany(AutomationLog::class, 'execution_id');
    }
}
