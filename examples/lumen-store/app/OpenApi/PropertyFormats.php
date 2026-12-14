<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Http\Resources\OrderResource;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;

final class PropertyFormats implements DocumentTransformer
{
    private const FORMATS = [
        OrderResource::class => ['placed_on' => 'date'],
    ];

    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $components = $document->components;

        foreach (self::FORMATS as $resource => $formats) {
            $schemaName = class_basename($resource);

            if (! $components->hasSchema($schemaName)) {
                continue;
            }

            $type = $components->getSchema($schemaName)->type;

            foreach ($formats as $property => $format) {
                $type->getProperty($property)->format($format);
            }
        }
    }
}
