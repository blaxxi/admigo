<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Aggregates\Aggregation;
use App\Rules\AllowedKeys;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;

abstract class AggregateRequest extends FormRequest
{
    abstract public function aggregation(): Aggregation;

    abstract protected function filterRules(): array;

    public function rules(): array
    {
        $filterRules = $this->filterRules();

        return [
            'metric' => ['required', 'string', Rule::in($this->aggregation()->metrics())],
            'groupBy' => ['sometimes', 'string', Rule::in($this->aggregation()->groupings())],
            'filter' => ['sometimes', 'array', new AllowedKeys(array_keys($filterRules))],
            ...Arr::prependKeysWith($filterRules, 'filter.'),
        ];
    }

    public function metric(): string
    {
        return $this->string('metric')->value();
    }

    public function groupBy(): ?string
    {
        return $this->filled('groupBy') ? $this->string('groupBy')->value() : null;
    }
}
