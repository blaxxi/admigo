<?php

declare(strict_types=1);

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

final class ResourceInUse extends BusinessRuleViolation
{
    public const SCHEMA = 'array{message: string}';

    public function status(): int
    {
        return Response::HTTP_CONFLICT;
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status());
    }
}
