<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\DeletesUnlessReferenced;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name', 'email', 'phone', 'phones', 'socials'])]
final class Customer extends Model
{
    use DeletesUnlessReferenced;
    use HasFactory;

    protected $attributes = ['phones' => '[]', 'socials' => '[]'];

    protected function casts(): array
    {
        return ['phones' => 'array', 'socials' => 'array'];
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    protected function referencedMessage(): string
    {
        return 'Customer has orders and cannot be deleted.';
    }
}
