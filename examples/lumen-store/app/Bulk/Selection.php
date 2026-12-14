<?php

declare(strict_types=1);

namespace App\Bulk;

use App\Rules\AllowedKeys;
use App\Rules\SelectsIdsOrFilter;
use App\Support\BatchLimit;
use Illuminate\Support\Arr;

final readonly class Selection
{
    private function __construct(
        public ?array $ids,
        public array $filter,
        public array $except,
    ) {}

    public static function rules(array $filterRules): array
    {
        return [
            'selection' => ['required', 'array', new AllowedKeys(['ids', 'filter', 'except']), new SelectsIdsOrFilter],
            'selection.ids' => ['sometimes', 'array', 'min:1', 'max:'.BatchLimit::MAX_ITEMS],
            'selection.ids.*' => ['integer', 'distinct'],
            'selection.filter' => ['sometimes', 'array', new AllowedKeys(array_keys($filterRules))],
            ...Arr::prependKeysWith($filterRules, 'selection.filter.'),
            'selection.except' => ['sometimes', 'array', 'max:'.BatchLimit::MAX_ITEMS],
            'selection.except.*' => ['integer'],
        ];
    }

    public static function fromValidated(array $selection): self
    {
        return new self(
            ids: isset($selection['ids']) ? array_map(intval(...), $selection['ids']) : null,
            filter: $selection['filter'] ?? [],
            except: array_map(intval(...), $selection['except'] ?? []),
        );
    }
}
