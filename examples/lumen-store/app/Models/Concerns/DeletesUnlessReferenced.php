<?php

declare(strict_types=1);

namespace App\Models\Concerns;

use App\Exceptions\ResourceInUse;
use App\Support\ForeignKeyViolation;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

trait DeletesUnlessReferenced
{
    abstract protected function referencedMessage(): string;

    public function deleteUnlessReferenced(): void
    {
        try {
            DB::transaction(fn () => $this->delete());
        } catch (QueryException $exception) {
            if (! ForeignKeyViolation::matches($exception)) {
                throw $exception;
            }

            throw new ResourceInUse($this->referencedMessage(), previous: $exception);
        }
    }
}
