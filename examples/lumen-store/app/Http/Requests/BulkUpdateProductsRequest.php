<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Bulk\Selection;
use App\Queries\ProductQuery;
use App\Rules\AllowedKeys;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Arr;

final class BulkUpdateProductsRequest extends FormRequest
{
    public function rules(): array
    {
        $fieldRules = ProductFields::rules(partial: true, prefix: 'data.');

        return [
            ...Selection::rules(ProductQuery::filterRules()),
            'data' => ['required', 'array', new AllowedKeys(array_keys($fieldRules))],
            ...Arr::prependKeysWith($fieldRules, 'data.'),
        ];
    }

    public function selection(): Selection
    {
        return Selection::fromValidated($this->validated('selection'));
    }

    public function productAttributes(): array
    {
        return ProductFields::toAttributes($this->validated('data'));
    }
}
