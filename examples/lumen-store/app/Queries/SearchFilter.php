<?php

declare(strict_types=1);

namespace App\Queries;

use Illuminate\Database\Eloquent\Builder;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\Filters\Filter;

final readonly class SearchFilter implements Filter
{
    private const ESCAPE = '\\';

    private function __construct(private array $columns) {}

    public static function on(string ...$columns): AllowedFilter
    {
        return self::named('search', ...$columns);
    }

    public static function named(string $name, string ...$columns): AllowedFilter
    {
        return AllowedFilter::custom($name, new self($columns))->delimiter('');
    }

    public function __invoke(Builder $query, mixed $value, string $property): void
    {
        if (! is_string($value)) {
            return;
        }

        $pattern = '%'.addcslashes($value, self::ESCAPE.'%_').'%';
        $grammar = $query->getQuery()->getGrammar();

        $query->where(function (Builder $query) use ($grammar, $pattern): void {
            foreach ($this->columns as $column) {
                $query->orWhereRaw(
                    sprintf("lower(%s) like lower(?) escape '%s'", $grammar->wrap($column), self::ESCAPE),
                    [$pattern],
                );
            }
        });
    }
}
