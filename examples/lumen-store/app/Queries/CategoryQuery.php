<?php

declare(strict_types=1);

namespace App\Queries;

use App\Models\Category;
use App\Rules\IdList;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

final class CategoryQuery
{
    private const SORT_COLUMNS = [
        'id' => 'id',
        'name' => 'name',
    ];

    public static function sortRule(): string
    {
        return SortFields::rule(self::SORT_COLUMNS);
    }

    public static function filterRules(): array
    {
        return [
            'id' => [new IdList],
            'parent_id' => ['integer'],
            'search' => ['string', 'max:120'],
        ];
    }

    public static function fromRequest(Request $request): QueryBuilder
    {
        return QueryBuilder::for(Category::class, $request)
            ->allowedFilters(
                AllowedFilter::exact('id'),
                AllowedFilter::exact('parent_id'),
                SearchFilter::on('name'),
            )
            ->allowedSorts(...SortFields::allowed(self::SORT_COLUMNS))
            ->defaultSort('id');
    }
}
