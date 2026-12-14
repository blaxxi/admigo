<?php

declare(strict_types=1);

namespace App\Queries;

use Spatie\QueryBuilder\AllowedSort;

final class SortFields
{
    public static function allowed(array $columns): array
    {
        return array_map(
            fn (string $name, string $column): AllowedSort => AllowedSort::field($name, $column),
            array_keys($columns),
            $columns,
        );
    }

    public static function rule(array $columns): string
    {
        $field = '-?(?:'.implode('|', array_map(preg_quote(...), array_keys($columns))).')';

        return "regex:/^{$field}(?:,{$field})*$/";
    }
}
