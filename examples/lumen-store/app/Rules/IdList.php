<?php

declare(strict_types=1);

namespace App\Rules;

use App\Support\BatchLimit;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final class IdList implements ValidationRule
{
    public const ID_PATTERN = '[0-9]{1,18}';

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (is_int($value) && $value >= 0) {
            return;
        }

        if (! is_string($value) || preg_match('/^'.self::ID_PATTERN.'(,'.self::ID_PATTERN.')*$/', $value) !== 1) {
            $fail('The :attribute must be a comma-separated list of ids.');

            return;
        }

        if (substr_count($value, ',') >= BatchLimit::MAX_ITEMS) {
            $fail(sprintf('The :attribute may list at most %d ids.', BatchLimit::MAX_ITEMS));
        }
    }
}
