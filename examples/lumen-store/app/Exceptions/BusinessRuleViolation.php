<?php

declare(strict_types=1);

namespace App\Exceptions;

use Illuminate\Contracts\Debug\ShouldntReport;
use Illuminate\Http\JsonResponse;
use RuntimeException;

abstract class BusinessRuleViolation extends RuntimeException implements ShouldntReport
{
    abstract public function status(): int;

    abstract public function render(): JsonResponse;
}
