<?php

declare(strict_types=1);

namespace App\OpenApi;

use Dedoc\Scramble\Support\Generator\Contracts\OpenApiSerializable;
use Dedoc\Scramble\Support\Generator\Types\Type;

final class OneOf extends Type
{
    public function __construct(private array $items)
    {
        parent::__construct('oneOf');
    }

    public function serializeAs31(): mixed
    {
        return $this->withItems(parent::serializeAs31(), fn (OpenApiSerializable $item): mixed => $item->serializeAs31());
    }

    public function serializeAs32(): mixed
    {
        return $this->withItems(parent::serializeAs32(), fn (OpenApiSerializable $item): mixed => $item->serializeAs32());
    }

    private function withItems(array $serialized, callable $serializeItem): array
    {
        unset($serialized['type']);

        return ['oneOf' => array_map($serializeItem, $this->items), ...$serialized];
    }
}
