<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Aggregates\Aggregation;
use App\Queries\ProductQuery;

final class AggregateProductsRequest extends AggregateRequest
{
    public function aggregation(): Aggregation
    {
        return ProductQuery::aggregation();
    }

    protected function filterRules(): array
    {
        return ProductQuery::filterRules();
    }
}
