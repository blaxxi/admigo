<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Queries\CustomerQuery;

final class ListCustomersRequest extends ListRequest
{
    protected function filterRules(): array
    {
        return CustomerQuery::filterRules();
    }

    protected function sortRule(): string
    {
        return CustomerQuery::sortRule();
    }
}
