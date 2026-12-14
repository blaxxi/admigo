<?php

declare(strict_types=1);

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;

final class InvalidOrderTransition extends BusinessRuleViolation
{
    public const SCHEMA = 'array{message: string, code: string, errors: array{status: list<string>}}';

    public function status(): int
    {
        return 422;
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage(), 'code' => 'invalid_order_transition', 'errors' => ['status' => [$this->getMessage()]]], $this->status());
    }
}
