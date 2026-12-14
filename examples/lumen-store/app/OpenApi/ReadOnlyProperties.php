<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Http\Resources\ProductResource;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;

final class ReadOnlyProperties implements DocumentTransformer
{
    private const PROPERTIES = [
        ProductResource::class => ['meta', 'display_name', 'images', 'tags', 'image_url', 'units_sold', 'revenue'],
    ];

    private const DESCRIPTIONS = [
        ProductResource::class => [
            'units_sold' => 'Units on order lines, excluding cancelled and refunded orders.',
            'revenue' => 'Line totals (quantity times unit price), excluding cancelled and refunded orders.',
        ],
    ];

    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $components = $document->components;

        foreach (self::PROPERTIES as $resource => $properties) {
            $schemaName = class_basename($resource);

            if (! $components->hasSchema($schemaName)) {
                continue;
            }

            $type = $components->getSchema($schemaName)->type;

            foreach ($properties as $property) {
                $description = self::DESCRIPTIONS[$resource][$property] ?? null;
                $keywords = ['readOnly' => true, ...($description === null ? [] : ['description' => $description])];
                $type->addProperty($property, new SchemaKeywords($type->getProperty($property), $keywords));
            }
        }
    }
}
