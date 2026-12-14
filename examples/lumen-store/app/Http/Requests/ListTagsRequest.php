<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Queries\SortFields;
use App\Rules\IdList;

final class ListTagsRequest extends ListRequest
{
    protected function filterRules(): array
    {
        return ['id' => [new IdList], 'search' => ['string', 'max:60']];
    }

    protected function sortRule(): string
    {
        return SortFields::rule(['id' => 'id', 'name' => 'name']);
    }
}
