<?php

declare(strict_types=1);

namespace App\Queries;

use Illuminate\Database\Eloquent\Builder;
use Spatie\QueryBuilder\Filters\Filter;

final class TagsFilter implements Filter
{
    public function __invoke(Builder $query, mixed $value, string $property): void
    {
        $ids = $value['in'] ?? [];
        $ids = is_array($ids) ? $ids : explode(',', (string) $ids);
        $query->whereHas('tags', fn (Builder $tags) => $tags->whereIn('tags.id', $ids));
    }
}
