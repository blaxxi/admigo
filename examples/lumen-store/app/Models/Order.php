<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\OrderStatus;
use App\Exceptions\AttributeRuleViolation;
use App\Exceptions\InvalidOrderTransition;
use App\Support\Money;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

#[Fillable(['customer_id', 'status', 'total_cents', 'refunded_cents', 'placed_on', 'payment'])]
final class Order extends Model
{
    use HasFactory;

    protected $attributes = [
        'refunded_cents' => 0,
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class)->withPivot(['quantity', 'unit_price_cents']);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(OrderLine::class)->orderBy('id');
    }

    public function refunds(): HasMany
    {
        return $this->hasMany(Refund::class)->orderBy('id');
    }

    public function refundableCents(): int
    {
        return $this->total_cents - $this->refunded_cents;
    }

    public function refundLimitCents(): int
    {
        return $this->status->isRefundable() ? $this->refundableCents() : 0;
    }

    public function refundViolation(int $cents): ?string
    {
        if (! $this->status->isRefundable()) {
            return 'Only paid or shipped orders can be refunded.';
        }

        if ($cents > $this->refundableCents()) {
            return sprintf('The amount may not exceed the refundable balance of %.2f.', Money::fromCents($this->refundableCents()));
        }

        return null;
    }

    public function refund(int $cents, string $reason): void
    {
        DB::transaction(function () use ($cents, $reason): void {
            $order = self::query()->lockForUpdate()->findOrFail($this->getKey());
            $order->ensureRefundable($cents);

            $order->refunded_cents += $cents;

            if ($order->refundableCents() === 0) {
                $order->status = OrderStatus::Refunded;
            }

            $order->save();
            $order->refunds()->create(['amount_cents' => $cents, 'reason' => $reason]);
        });

        $this->refresh();
    }

    public function transitionTo(OrderStatus $next): void
    {
        DB::transaction(function () use ($next): void {
            $order = self::query()->lockForUpdate()->findOrFail($this->id);
            if (! $order->status->canTransitionTo($next)) {
                throw new InvalidOrderTransition("Cannot change order status from {$order->status->value} to {$next->value}.");
            }
            if ($next === OrderStatus::Refunded) {
                $order->refund($order->refundableCents(), 'Order status changed to refunded.');
            } else {
                $order->update(['status' => $next]);
            }
        });
        $this->refresh();
    }

    protected function casts(): array
    {
        return [
            'status' => OrderStatus::class,
            'total_cents' => 'integer',
            'refunded_cents' => 'integer',
            'placed_on' => 'date',
            'payment' => 'array',
        ];
    }

    private function ensureRefundable(int $cents): void
    {
        $violation = $this->refundViolation($cents);

        if ($violation !== null) {
            throw new AttributeRuleViolation('amount', $violation);
        }
    }
}
