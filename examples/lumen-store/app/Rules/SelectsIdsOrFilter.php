<?php

declare(strict_types=1);

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final class SelectsIdsOrFilter implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_array($value) || array_key_exists('ids', $value) === array_key_exists('filter', $value)) {
            $fail('The :attribute must contain either ids or filter.');
        }
    }
}
