<?php

declare(strict_types=1);

namespace App\Products;

use App\Enums\OrderStatus;

final class ProductSales
{
    public const EXCLUDED_STATUSES = [OrderStatus::Cancelled, OrderStatus::Refunded];

    public static function unitsSold(): string
    {
        return self::total('order_product.quantity');
    }

    public static function revenueCents(): string
    {
        return self::total('order_product.quantity * order_product.unit_price_cents');
    }

    private static function total(string $amount): string
    {
        $excluded = implode(', ', array_map(fn (OrderStatus $status): string => "'{$status->value}'", self::EXCLUDED_STATUSES));

        return "(SELECT COALESCE(SUM({$amount}), 0) FROM order_product INNER JOIN orders ON orders.id = order_product.order_id"
            ." WHERE order_product.product_id = products.id AND orders.status NOT IN ({$excluded}))";
    }
}
