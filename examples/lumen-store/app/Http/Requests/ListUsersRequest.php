<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Queries\UserQuery;

final class ListUsersRequest extends ListRequest
{
    protected function filterRules(): array
    {
        return UserQuery::filterRules();
    }

    protected function sortRule(): string
    {
        return UserQuery::sortRule();
    }
}
