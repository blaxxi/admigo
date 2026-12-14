<?php

declare(strict_types=1);

namespace App\Queries;

use App\Aggregates\Aggregation;
use App\Models\Customer;
use App\Rules\IdList;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

final class CustomerQuery
{
    private const SORT_COLUMNS = [
        'id' => 'id',
        'name' => 'name',
        'email' => 'email',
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
            'search' => ['string', 'max:120'],
        ];
    }

    public static function aggregation(): Aggregation
    {
        return new Aggregation(timeGroups: ['created_at' => 'created_at']);
    }

    public static function fromRequest(Request $request): QueryBuilder
    {
        return self::filtered($request)
            ->allowedSorts(...SortFields::allowed(self::SORT_COLUMNS))
            ->defaultSort('id');
    }

    public static function filtered(Request $request): QueryBuilder
    {
        return QueryBuilder::for(Customer::class, $request)
            ->allowedFilters(
                AllowedFilter::exact('id'),
                SearchFilter::on('name', 'email'),
            );
    }
}
