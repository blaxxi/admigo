<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

#[Fillable(['path', 'width', 'height', 'position'])]
final class ProductImage extends Model
{
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function url(): string
    {
        return url(Storage::disk('public')->url($this->path));
    }

    protected function casts(): array
    {
        return ['width' => 'integer', 'height' => 'integer', 'position' => 'integer'];
    }
}
