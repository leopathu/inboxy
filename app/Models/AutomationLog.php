<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AutomationLog extends Model
{
    protected $fillable = [
        'execution_id',
        'node_id',
        'node_type',
        'status',
        'message',
        'data',
        'executed_at',
        'execution_time_ms',
    ];

    protected $casts = [
        'data' => 'array',
        'executed_at' => 'datetime',
    ];

    public function execution(): BelongsTo
    {
        return $this->belongsTo(AutomationExecution::class, 'execution_id');
    }
}
