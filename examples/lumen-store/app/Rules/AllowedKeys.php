<?php

declare(strict_types=1);

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final readonly class AllowedKeys implements ValidationRule
{
    private array $keys;

    public function __construct(array $keys)
    {
        $this->keys = array_values(array_unique(array_map(fn (string $key): string => explode('.', $key)[0], $keys)));
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (is_array($value) && array_diff(array_keys($value), $this->keys) !== []) {
            $fail(sprintf('The :attribute field may only contain: %s.', implode(', ', $this->keys)));
        }
    }
}
