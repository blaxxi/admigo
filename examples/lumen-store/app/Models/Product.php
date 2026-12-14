<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\ProductStatus;
use App\Exceptions\AttributeRuleViolation;
use App\Models\Concerns\DeletesUnlessReferenced;
use App\Products\ProductSales;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Expression;
use Illuminate\Support\Facades\Storage;

#[Fillable(['name', 'description', 'price_cents', 'status', 'category_id', 'rating'])]
final class Product extends Model
{
    use DeletesUnlessReferenced;
    use HasFactory;

    protected $with = ['images', 'tags'];

    public function images(): HasMany
    {
        return $this->hasMany(ProductImage::class)->orderBy('position')->orderBy('id');
    }

    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class)->orderBy('tags.id');
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function orders(): BelongsToMany
    {
        return $this->belongsToMany(Order::class)->withPivot(['quantity', 'unit_price_cents']);
    }

    public function hasOrders(): bool
    {
        return $this->orders_exists ?? $this->orders()->exists();
    }

    public function unitsSold(): int
    {
        return $this->sales('units_sold', ProductSales::unitsSold());
    }

    public function revenueCents(): int
    {
        return $this->sales('revenue_cents', ProductSales::revenueCents());
    }

    public function allowedStatuses(): array
    {
        if (! $this->exists || ! $this->hasOrders()) {
            return ProductStatus::cases();
        }

        $persisted = $this->getOriginal('status');

        return array_values(array_filter(
            ProductStatus::cases(),
            fn (ProductStatus $status): bool => $status !== ProductStatus::Draft || $status === $persisted,
        ));
    }

    public function statusViolation(ProductStatus $status): ?string
    {
        if (in_array($status, $this->allowedStatuses(), true)) {
            return null;
        }

        return 'Products with orders cannot return to draft.';
    }

    public function imageUrl(): ?string
    {
        if ($this->image_path === null) {
            return null;
        }

        return url(Storage::disk('public')->url($this->image_path));
    }

    protected function referencedMessage(): string
    {
        return 'Product has orders and cannot be deleted.';
    }

    #[Scope]
    protected function withSales(Builder $query): void
    {
        $query
            ->select($query->qualifyColumn('*'))
            ->selectRaw(ProductSales::unitsSold().' as units_sold')
            ->selectRaw(ProductSales::revenueCents().' as revenue_cents');
    }

    protected static function booted(): void
    {
        self::saving(function (self $product): void {
            $product->ensureStatusAllowed();
            $product->ensureSellable();
        });
    }

    protected function casts(): array
    {
        return [
            'name' => 'array',
            'description' => 'array',
            'price_cents' => 'integer',
            'rating' => 'integer',
            'status' => ProductStatus::class,
        ];
    }

    private function sales(string $attribute, string $expression): int
    {
        if (array_key_exists($attribute, $this->attributes)) {
            return (int) $this->attributes[$attribute];
        }

        if (! $this->exists) {
            return 0;
        }

        return (int) self::query()->whereKey($this->getKey())->toBase()->value(new Expression($expression));
    }

    private function ensureStatusAllowed(): void
    {
        if (! $this->isDirty('status')) {
            return;
        }

        $violation = $this->statusViolation($this->status);

        if ($violation !== null) {
            throw new AttributeRuleViolation('status', $violation);
        }
    }

    private function ensureSellable(): void
    {
        if ($this->status !== ProductStatus::Active || $this->price_cents !== 0) {
            return;
        }

        $attribute = $this->isDirty('price_cents') && ! $this->isDirty('status') ? 'price' : 'status';

        throw new AttributeRuleViolation($attribute, 'Free products cannot be active.');
    }
}
