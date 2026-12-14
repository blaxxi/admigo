<?php

declare(strict_types=1);

namespace App\Enums;

enum OrderStatus: string
{
    case Pending = 'pending';
    case Paid = 'paid';
    case Shipped = 'shipped';
    case Refunded = 'refunded';
    case Cancelled = 'cancelled';

    public function canTransitionTo(self $next): bool
    {
        return in_array($next, match ($this) {
            self::Pending => [self::Paid, self::Cancelled],
            self::Paid => [self::Shipped, self::Refunded],
            self::Shipped => [self::Refunded],
            self::Refunded, self::Cancelled => [],
        }, true);
    }

    public function isRefundable(): bool
    {
        return in_array($this, [self::Paid, self::Shipped], true);
    }

    public function isSettled(): bool
    {
        return in_array($this, [self::Paid, self::Shipped, self::Refunded], true);
    }
}
