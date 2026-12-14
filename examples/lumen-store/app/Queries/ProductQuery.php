<?php

declare(strict_types=1);

namespace App\Queries;

use App\Aggregates\Aggregation;
use App\Enums\ProductStatus;
use App\Models\Product;
use App\Products\ProductSales;
use App\Rules\IdList;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

final class ProductQuery
{
    private const SORT_COLUMNS = [
        'id' => 'id',
        'name' => 'name->en',
        'price' => 'price_cents',
        'created_at' => 'created_at',
        'units_sold' => 'units_sold',
        'revenue' => 'revenue_cents',
        'rating' => 'rating',
    ];

    public static function sortRule(): string
    {
        return SortFields::rule(self::SORT_COLUMNS);
    }

    public static function filterRules(): array
    {
        return [
            'id' => [new IdList],
            'status' => [Rule::enum(ProductStatus::class)],
            'category_id' => [new IdList],
            'rating' => ['integer', 'between:1,5'],
            'search' => ['string', 'max:120'],
            'name' => ['string', 'max:120'],
            'description' => ['string', 'max:120'],
            'tags' => ['array:in', 'required_array_keys:in'],
            'tags.in' => [new IdList],
        ];
    }

    public static function aggregation(): Aggregation
    {
        return new Aggregation(
            moneySums: ['revenue' => ProductSales::revenueCents()],
            quantitySums: ['units_sold' => ProductSales::unitsSold()],
            groups: ['status' => 'status', 'category_id' => 'category_id'],
        );
    }

    public static function fromRequest(Request $request): QueryBuilder
    {
        return self::filtered($request)
            ->withSales()
            ->allowedSorts(...SortFields::allowed(self::SORT_COLUMNS))
            ->defaultSort('id');
    }

    public static function filtered(Request $request): QueryBuilder
    {
        return QueryBuilder::for(Product::class, $request)
            ->allowedFilters(
                AllowedFilter::exact('id'),
                AllowedFilter::exact('status'),
                AllowedFilter::exact('category_id'),
                AllowedFilter::exact('rating'),
                SearchFilter::on('name->en', 'name->de', 'name->ru', 'description->en', 'description->de', 'description->ru'),
                AllowedFilter::custom('tags', new TagsFilter),
                SearchFilter::named('name', 'name->en', 'name->de', 'name->ru'),
                SearchFilter::named('description', 'description->en', 'description->de', 'description->ru'),
            );
    }

    public static function fromFilters(array $filters): QueryBuilder
    {
        return self::fromRequest(new Request(['filter' => $filters]));
    }
}
