<?php

declare(strict_types=1);

namespace App\OpenApi;

use Dedoc\Scramble\Support\Generator\Types\Type;

final class SchemaKeywords extends Type
{
    public function __construct(private readonly Type $schema, private readonly array $keywords)
    {
        parent::__construct($schema->type);
    }

    public function serializeAs31(): mixed
    {
        return [...$this->schema->serializeAs31(), ...$this->keywords];
    }

    public function serializeAs32(): mixed
    {
        return [...$this->schema->serializeAs32(), ...$this->keywords];
    }
}
