<?php

declare(strict_types=1);

namespace App\Bulk;

use Closure;

final class SelectionResolver
{
    public function resolve(Selection $selection, Closure $queryForFilters): ResolvedSelection
    {
        if ($selection->ids === null) {
            return new ResolvedSelection(
                $queryForFilters($selection->filter)->whereKeyNot($selection->except)->get(),
                [],
            );
        }

        $models = $queryForFilters([])->whereKey($selection->ids)->get();

        return new ResolvedSelection(
            $models,
            array_values(array_diff($selection->ids, $models->modelKeys())),
        );
    }
}
