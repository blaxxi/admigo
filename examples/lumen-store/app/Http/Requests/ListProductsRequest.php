<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Queries\ProductQuery;

final class ListProductsRequest extends ListRequest
{
    protected function filterRules(): array
    {
        return ProductQuery::filterRules();
    }

    protected function sortRule(): string
    {
        return ProductQuery::sortRule();
    }
}
