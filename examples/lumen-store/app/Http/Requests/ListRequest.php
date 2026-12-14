<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Rules\AllowedKeys;
use App\Support\BatchLimit;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Arr;

abstract class ListRequest extends FormRequest
{
    private const DEFAULT_PER_PAGE = 15;

    public const MAX_PER_PAGE = BatchLimit::MAX_ITEMS;

    abstract protected function filterRules(): array;

    abstract protected function sortRule(): string;

    public function rules(): array
    {
        $filterRules = $this->filterRules();

        return [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:'.self::MAX_PER_PAGE],
            'sort' => ['sometimes', 'string', $this->sortRule()],
            'filter' => ['sometimes', 'array', new AllowedKeys(array_keys($filterRules))],
            ...Arr::prependKeysWith($filterRules, 'filter.'),
        ];
    }

    public function perPage(): int
    {
        return $this->integer('per_page', self::DEFAULT_PER_PAGE);
    }

    protected function prepareForValidation(): void
    {
        if ($this->integer('per_page') > self::MAX_PER_PAGE) {
            $this->merge(['per_page' => self::MAX_PER_PAGE]);
        }
    }
}
