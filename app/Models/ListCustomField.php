<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ListCustomField extends Model
{
    protected $fillable = [
        'list_id',
        'field_name',
        'field_label',
        'field_type',
        'field_order',
        'is_required',
    ];

    protected $casts = [
        'is_required' => 'boolean',
        'field_order' => 'integer',
    ];

    public function list(): BelongsTo
    {
        return $this->belongsTo(EmailList::class, 'list_id');
    }
}
