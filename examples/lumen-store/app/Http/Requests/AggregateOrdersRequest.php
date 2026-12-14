<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Aggregates\Aggregation;
use App\Queries\OrderQuery;

final class AggregateOrdersRequest extends AggregateRequest
{
    public function aggregation(): Aggregation
    {
        return OrderQuery::aggregation();
    }

    protected function filterRules(): array
    {
        return OrderQuery::filterRules();
    }
}
