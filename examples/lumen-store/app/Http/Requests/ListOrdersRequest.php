<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Queries\OrderQuery;

final class ListOrdersRequest extends ListRequest
{
    protected function filterRules(): array
    {
        return OrderQuery::filterRules();
    }

    protected function sortRule(): string
    {
        return OrderQuery::sortRule();
    }
}
