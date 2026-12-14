<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Models\Customer;
use App\Models\Order;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use Illuminate\Database\Eloquent\Factories\Factory;

final class OrderFactory extends Factory
{
    private const CARD_BRANDS = ['visa', 'mastercard', 'amex'];

    private const UNSETTLED_PAYMENT_PERCENT = 30;

    private const INVOICE_TERMS = ['+14 days', '+30 days'];

    private const HISTORY_DAYS = 180;

    private const RECENCY_SKEW = 1.5;

    private const FRESH_DAYS = 3;

    private const SETTLING_DAYS = 14;

    private const REFUND_REASON = 'Customer returned the items.';

    protected $model = Order::class;

    public function definition(): array
    {
        return [
            'customer_id' => Customer::factory(),
            'placed_on' => now()->subDays((int) floor(self::HISTORY_DAYS * fake()->randomFloat(6, 0, 1) ** self::RECENCY_SKEW))->format('Y-m-d'),
            'status' => fn (array $attributes): OrderStatus => self::statusFor($attributes['placed_on']),
            'total_cents' => fake()->numberBetween(1000, 100000),
            'refunded_cents' => fn (array $attributes): int => self::status($attributes) === OrderStatus::Refunded
                ? $attributes['total_cents']
                : 0,
            'payment' => fn (array $attributes): ?array => $this->payment(self::status($attributes), $attributes['placed_on']),
            'created_at' => fn (array $attributes): CarbonImmutable => self::placedAt($attributes['placed_on']),
            'updated_at' => fn (array $attributes): CarbonImmutable => self::settledAt(self::status($attributes), $attributes['created_at']),
        ];
    }

    public function configure(): static
    {
        return $this->afterCreating(function (Order $order): void {
            if ($order->refunded_cents > 0) {
                $order->refunds()->create([
                    'amount_cents' => $order->refunded_cents,
                    'reason' => self::REFUND_REASON,
                    'created_at' => $order->updated_at,
                    'updated_at' => $order->updated_at,
                ]);
            }
        });
    }

    private static function placedAt(string $placedOn): CarbonImmutable
    {
        $placed = CarbonImmutable::parse($placedOn)->setTime(fake()->numberBetween(7, 22), fake()->numberBetween(0, 59), fake()->numberBetween(0, 59));

        return $placed->min(CarbonImmutable::now());
    }

    private static function settledAt(OrderStatus $status, CarbonImmutable $createdAt): CarbonImmutable
    {
        $settled = match ($status) {
            OrderStatus::Pending => $createdAt,
            OrderStatus::Paid => $createdAt->addMinutes(fake()->numberBetween(1, 90)),
            OrderStatus::Cancelled => $createdAt->addHours(fake()->numberBetween(1, 48)),
            OrderStatus::Shipped => $createdAt->addHours(fake()->numberBetween(20, 96)),
            OrderStatus::Refunded => $createdAt->addDays(fake()->numberBetween(3, 12)),
        };

        return $settled->min(CarbonImmutable::now());
    }

    private static function statusFor(string $placedOn): OrderStatus
    {
        $age = (int) now()->startOfDay()->diffInDays($placedOn, true);
        $roll = fake()->numberBetween(1, 100);

        return match (true) {
            $age < self::FRESH_DAYS => match (true) {
                $roll <= 55 => OrderStatus::Pending,
                $roll <= 95 => OrderStatus::Paid,
                default => OrderStatus::Cancelled,
            },
            $age <= self::SETTLING_DAYS => match (true) {
                $roll <= 45 => OrderStatus::Paid,
                $roll <= 90 => OrderStatus::Shipped,
                $roll <= 95 => OrderStatus::Refunded,
                default => OrderStatus::Cancelled,
            },
            default => match (true) {
                $roll <= 82 => OrderStatus::Shipped,
                $roll <= 90 => OrderStatus::Refunded,
                $roll <= 96 => OrderStatus::Cancelled,
                default => OrderStatus::Paid,
            },
        };
    }

    private static function status(array $attributes): OrderStatus
    {
        $status = $attributes['status'];

        return $status instanceof OrderStatus ? $status : OrderStatus::from($status);
    }

    private function payment(OrderStatus $status, string $placedOn): ?array
    {
        if (! $status->isSettled() && ! fake()->boolean(self::UNSETTLED_PAYMENT_PERCENT)) {
            return null;
        }

        return match (fake()->randomElement(PaymentMethod::cases())) {
            PaymentMethod::Card => [
                'method' => PaymentMethod::Card->value,
                'brand' => fake()->randomElement(self::CARD_BRANDS),
                'last4' => fake()->numerify('####'),
            ],
            PaymentMethod::Invoice => [
                'method' => PaymentMethod::Invoice->value,
                'number' => fake()->unique()->numerify('INV-######'),
                'due_on' => (new DateTimeImmutable($placedOn))->modify(fake()->randomElement(self::INVOICE_TERMS))->format('Y-m-d'),
            ],
        };
    }
}
