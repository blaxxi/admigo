<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Aggregates\Aggregation;
use App\Queries\CustomerQuery;

final class AggregateCustomersRequest extends AggregateRequest
{
    public function aggregation(): Aggregation
    {
        return CustomerQuery::aggregation();
    }

    protected function filterRules(): array
    {
        return CustomerQuery::filterRules();
    }
}
