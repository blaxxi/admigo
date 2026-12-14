<?php

declare(strict_types=1);

namespace App\Support;

use Illuminate\Database\QueryException;

final class ForeignKeyViolation
{
    private const POSTGRES_STATES = ['23503', '23001'];

    private const SQLITE_CONSTRAINT_CODE = 19;

    public static function matches(QueryException $exception): bool
    {
        [$state, $driverCode] = ($exception->errorInfo ?? []) + [null, null];

        return in_array($state, self::POSTGRES_STATES, true)
            || ($driverCode === self::SQLITE_CONSTRAINT_CODE && str_contains($exception->getMessage(), 'FOREIGN KEY'));
    }
}
