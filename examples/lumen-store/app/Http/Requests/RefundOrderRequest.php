<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\Order;
use App\Rules\RefundableAmount;
use App\Support\Money;
use Illuminate\Foundation\Http\FormRequest;

final class RefundOrderRequest extends FormRequest
{
    private const REASON_MIN_LENGTH = 3;

    private const REASON_MAX_LENGTH = 500;

    public static function jsonSchema(Order $order): array
    {
        return [
            'type' => 'object',
            'required' => ['amount', 'reason'],
            'properties' => [
                'amount' => ['type' => 'number', 'exclusiveMinimum' => 0, 'maximum' => Money::fromCents($order->refundLimitCents())],
                'reason' => ['type' => 'string', 'minLength' => self::REASON_MIN_LENGTH, 'maxLength' => self::REASON_MAX_LENGTH],
            ],
        ];
    }

    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'gt:0', 'max:'.Money::maxAmount(), 'decimal:0,2', new RefundableAmount($this->order())],
            'reason' => ['required', 'string', 'min:'.self::REASON_MIN_LENGTH, 'max:'.self::REASON_MAX_LENGTH],
        ];
    }

    public function amountInCents(): int
    {
        return Money::toCents($this->validated('amount'));
    }

    public function reason(): string
    {
        return $this->validated('reason');
    }

    private function order(): Order
    {
        return $this->route('order');
    }
}
