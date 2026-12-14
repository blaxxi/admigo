<?php

declare(strict_types=1);

namespace App\Queries;

use App\Support\Money;
use Illuminate\Database\Eloquent\Builder;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\Filters\Filter;

final readonly class AmountAboveFilter implements Filter
{
    public const OPERATOR = 'gt';

    private function __construct(private string $column) {}

    public static function on(string $name, string $column): AllowedFilter
    {
        return AllowedFilter::custom($name, new self($column));
    }

    public static function rules(string $name): array
    {
        return [
            $name => ['array:'.self::OPERATOR, 'required_array_keys:'.self::OPERATOR],
            $name.'.'.self::OPERATOR => ['numeric', 'min:0', 'max:'.Money::maxAmount()],
        ];
    }

    public function __invoke(Builder $query, mixed $value, string $property): void
    {
        if (! is_array($value) || ! is_numeric($value[self::OPERATOR] ?? null)) {
            return;
        }

        $query->where($this->column, '>', Money::toCents($value[self::OPERATOR]));
    }
}
