<?php

declare(strict_types=1);

namespace App\Bulk;

use Illuminate\Database\Eloquent\Collection;

final readonly class ResolvedSelection
{
    public function __construct(
        public Collection $models,
        public array $missingIds,
    ) {}
}
