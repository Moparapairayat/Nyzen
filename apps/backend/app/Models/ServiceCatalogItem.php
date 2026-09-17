<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ServiceCatalogItem extends Model
{
    protected $fillable = [
        'module',
        'category',
        'code',
        'title',
        'subtitle',
        'meta',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'meta' => 'array',
            'is_active' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    protected function setMetaAttribute(mixed $value): void
    {
        if (is_string($value)) {
            $decoded = json_decode($value, true);
            $this->attributes['meta'] = json_encode(
                is_array($decoded) ? $decoded : [],
                JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE,
            );

            return;
        }

        if (is_array($value)) {
            $this->attributes['meta'] = json_encode(
                $value,
                JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE,
            );

            return;
        }

        $this->attributes['meta'] = null;
    }
}
