<?php

declare(strict_types=1);

namespace App\Rules;

use App\Models\Order;
use App\Support\Money;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final readonly class RefundableAmount implements ValidationRule
{
    public function __construct(private Order $order) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_numeric($value) || (float) $value > Money::maxAmount()) {
            return;
        }

        $violation = $this->order->refundViolation(Money::toCents($value));

        if ($violation !== null) {
            $fail($violation);
        }
    }
}
