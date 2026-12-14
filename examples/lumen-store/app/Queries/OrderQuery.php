<?php

declare(strict_types=1);

namespace App\Queries;

use App\Aggregates\Aggregation;
use App\Enums\OrderStatus;
use App\Models\Order;
use App\Rules\IdList;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

final class OrderQuery
{
    private const SORT_COLUMNS = [
        'id' => 'id',
        'placed_on' => 'placed_on',
        'total' => 'total_cents',
        'refunded' => 'refunded_cents',
        'created_at' => 'created_at',
    ];

    public static function sortRule(): string
    {
        return SortFields::rule(self::SORT_COLUMNS);
    }

    public static function filterRules(): array
    {
        return [
            'id' => [new IdList],
            'status' => [Rule::enum(OrderStatus::class)],
            'customer_id' => ['integer'],
            'placed_on' => ['date_format:Y-m-d'],
            ...AmountAboveFilter::rules('refunded'),
        ];
    }

    public static function aggregation(): Aggregation
    {
        return new Aggregation(
            moneySums: ['total' => 'total_cents', 'refunded' => 'refunded_cents'],
            groups: ['status' => 'status', 'customer_id' => 'customer_id'],
            timeGroups: ['placed_on' => 'placed_on'],
        );
    }

    public static function fromRequest(Request $request): QueryBuilder
    {
        return self::filtered($request)
            ->allowedSorts(...SortFields::allowed(self::SORT_COLUMNS))
            ->defaultSort('id');
    }

    public static function filtered(Request $request): QueryBuilder
    {
        return QueryBuilder::for(Order::class, $request)
            ->allowedFilters(
                AllowedFilter::exact('id'),
                AllowedFilter::exact('status'),
                AllowedFilter::exact('customer_id'),
                AllowedFilter::callback('placed_on', fn (Builder $query, string $day): Builder => $query->whereDate('placed_on', $day)),
                AmountAboveFilter::on('refunded', 'refunded_cents'),
            );
    }
}
