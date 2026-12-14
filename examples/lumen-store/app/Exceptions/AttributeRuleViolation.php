<?php

declare(strict_types=1);

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

final class AttributeRuleViolation extends BusinessRuleViolation
{
    public function __construct(public readonly string $attribute, string $message)
    {
        parent::__construct($message);
    }

    public function status(): int
    {
        return Response::HTTP_UNPROCESSABLE_ENTITY;
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage(),
            'errors' => [$this->attribute => [$this->getMessage()]],
        ], $this->status());
    }
}
