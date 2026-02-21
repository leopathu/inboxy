<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AutomationNode extends Model
{
    protected $fillable = [
        'workflow_id',
        'node_id',
        'type',
        'node_type',
        'label',
        'config',
        'position',
        'executions',
        'successes',
        'failures',
    ];

    protected $casts = [
        'config' => 'array',
        'position' => 'array',
    ];

    public function workflow(): BelongsTo
    {
        return $this->belongsTo(AutomationWorkflow::class, 'workflow_id');
    }
}
