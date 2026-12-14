<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Queries\CategoryQuery;

final class ListCategoriesRequest extends ListRequest
{
    protected function filterRules(): array
    {
        return CategoryQuery::filterRules();
    }

    protected function sortRule(): string
    {
        return CategoryQuery::sortRule();
    }
}
