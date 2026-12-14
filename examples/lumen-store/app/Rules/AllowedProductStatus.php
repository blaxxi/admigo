<?php

declare(strict_types=1);

namespace App\Rules;

use App\Enums\ProductStatus;
use App\Models\Product;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final readonly class AllowedProductStatus implements ValidationRule
{
    public function __construct(private Product $product) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $status = is_string($value) ? ProductStatus::tryFrom($value) : null;

        if ($status === null) {
            return;
        }

        $violation = $this->product->statusViolation($status);

        if ($violation !== null) {
            $fail($violation);
        }
    }
}
