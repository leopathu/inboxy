<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class AutomationWorkflow extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'brand_id',
        'name',
        'description',
        'status',
        'canvas_data',
        'version',
        'published_at',
        'total_entered',
        'total_completed',
        'total_active',
    ];

    protected $casts = [
        'canvas_data' => 'array',
        'published_at' => 'datetime',
    ];

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }

    public function nodes(): HasMany
    {
        return $this->hasMany(AutomationNode::class, 'workflow_id');
    }

    public function connections(): HasMany
    {
        return $this->hasMany(AutomationConnection::class, 'workflow_id');
    }

    public function executions(): HasMany
    {
        return $this->hasMany(AutomationExecution::class, 'workflow_id');
    }

    public function activeExecutions(): HasMany
    {
        return $this->executions()->whereIn('status', ['waiting', 'running']);
    }
}
