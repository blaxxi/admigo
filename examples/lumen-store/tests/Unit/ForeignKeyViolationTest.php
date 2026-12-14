<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Support\ForeignKeyViolation;
use Illuminate\Database\QueryException;
use PDOException;
use PHPUnit\Framework\TestCase;

final class ForeignKeyViolationTest extends TestCase
{
    public function test_should_not_match_when_driver_exception_has_no_error_info(): void
    {
        $exception = new QueryException('sqlite', 'delete from products', [], new PDOException('Connection lost'));

        $this->assertFalse(ForeignKeyViolation::matches($exception));
    }

    public function test_should_match_postgres_foreign_key_state(): void
    {
        $this->assertTrue(ForeignKeyViolation::matches($this->queryException(['23503', 7, 'violates foreign key constraint'])));
    }

    public function test_should_match_postgres_restrict_state(): void
    {
        $this->assertTrue(ForeignKeyViolation::matches($this->queryException(['23001', 7, 'violates RESTRICT setting of foreign key constraint'])));
    }

    public function test_should_match_sqlite_foreign_key_constraint(): void
    {
        $this->assertTrue(ForeignKeyViolation::matches($this->queryException(['23000', 19, 'FOREIGN KEY constraint failed'])));
    }

    public function test_should_not_match_other_constraint_violations(): void
    {
        $this->assertFalse(ForeignKeyViolation::matches($this->queryException(['23000', 19, 'UNIQUE constraint failed'])));
    }

    private function queryException(array $errorInfo): QueryException
    {
        $driverException = new PDOException($errorInfo[2]);
        $driverException->errorInfo = $errorInfo;

        return new QueryException('sqlite', 'delete from products', [], $driverException);
    }
}
