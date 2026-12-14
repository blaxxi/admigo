<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Http\Requests\BulkUpdateProductsRequest;
use App\Http\Requests\StoreProductRequest;
use App\Http\Requests\UpdateProductRequest;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\StringType;

final class TranslatableFields implements DocumentTransformer
{
    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        foreach (['ProductResource', StoreProductRequest::class, UpdateProductRequest::class, BulkUpdateProductsRequest::class] as $name) {
            $type = $document->components->getSchema($name)?->type;
            if ($name === BulkUpdateProductsRequest::class) {
                $type = $type?->getProperty('data');
                if ($type instanceof SchemaKeywords) {
                    continue;
                }
            }
            if (! $type instanceof ObjectType) {
                continue;
            }
            foreach (['name' => 120, 'description' => 5000] as $field => $max) {
                $locales = (new ObjectType)->setRequired(['en']);
                foreach (['en', 'de', 'ru'] as $locale) {
                    $locales->addProperty($locale, (new StringType)->setMin(1)->setMax($max));
                }
                $type->addProperty($field, new SchemaKeywords($locales, ['x-translatable' => true, 'additionalProperties' => false]));
            }
        }
    }
}
