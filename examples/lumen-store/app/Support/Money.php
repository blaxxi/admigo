<?php

declare(strict_types=1);

namespace App\Support;

final class Money
{
    public const MAX_CENTS = 2147483647;

    private const CENTS_PER_UNIT = 100;

    public static function maxAmount(): float
    {
        return self::fromCents(self::MAX_CENTS);
    }

    public static function toCents(float|int|string $amount): int
    {
        return (int) round((float) $amount * self::CENTS_PER_UNIT);
    }

    public static function fromCents(int $cents): float
    {
        return round($cents / self::CENTS_PER_UNIT, 2);
    }
}
