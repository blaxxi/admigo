<?php

declare(strict_types=1);

namespace App\Bulk;

use App\Exceptions\BusinessRuleViolation;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final readonly class BulkResult
{
    public const SCHEMA = 'array{succeeded: list<int>, failed: list<array{id: int, message: string, status: int}>}';

    private function __construct(
        public array $succeeded,
        public array $failed,
    ) {}

    public static function run(ResolvedSelection $selection, string $missingMessage, Closure $action): self
    {
        $succeeded = [];
        $failed = [];

        foreach ($selection->models as $model) {
            $violation = self::attempt($model, $action);

            if ($violation === null) {
                $succeeded[] = $model->getKey();
            } else {
                $failed[] = self::failure($model->getKey(), $violation->getMessage(), $violation->status());
            }
        }

        foreach ($selection->missingIds as $id) {
            $failed[] = self::failure($id, $missingMessage, Response::HTTP_NOT_FOUND);
        }

        return new self($succeeded, $failed);
    }

    private static function attempt(Model $model, Closure $action): ?BusinessRuleViolation
    {
        try {
            DB::transaction(fn () => $action($model));
        } catch (BusinessRuleViolation $violation) {
            return $violation;
        }

        return null;
    }

    private static function failure(int $id, string $message, int $status): array
    {
        return ['id' => $id, 'message' => $message, 'status' => $status];
    }
}
