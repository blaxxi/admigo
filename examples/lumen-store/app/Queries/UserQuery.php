<?php

declare(strict_types=1);

namespace App\Queries;

use App\Models\User;
use App\Rules\IdList;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

final class UserQuery
{
    private const SORT_COLUMNS = [
        'id' => 'id',
        'name' => 'name',
        'email' => 'email',
        'role' => 'role',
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

    public static function fromRequest(Request $request): QueryBuilder
    {
        return QueryBuilder::for(User::class, $request)
            ->allowedFilters(
                AllowedFilter::exact('id'),
                SearchFilter::on('name', 'email'),
            )
            ->allowedSorts(...SortFields::allowed(self::SORT_COLUMNS))
            ->defaultSort('id');
    }
}
