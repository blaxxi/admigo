<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Bulk\Selection;
use App\Queries\ProductQuery;
use Illuminate\Foundation\Http\FormRequest;

final class BulkDeleteProductsRequest extends FormRequest
{
    public function rules(): array
    {
        return Selection::rules(ProductQuery::filterRules());
    }

    public function selection(): Selection
    {
        return Selection::fromValidated($this->validated('selection'));
    }
}
