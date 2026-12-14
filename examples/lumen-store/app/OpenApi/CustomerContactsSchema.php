<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Http\Requests\StoreCustomerRequest;
use App\Http\Requests\UpdateCustomerRequest;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Types\ArrayType;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\StringType;

final class CustomerContactsSchema implements DocumentTransformer
{
    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $phone = (new ObjectType)->setRequired(['label', 'number'])
            ->addProperty('label', (new StringType)->enum(['mobile', 'work', 'home']))
            ->addProperty('number', (new StringType)->pattern('^\+[1-9][0-9]{1,14}$'));
        $social = (new ObjectType)->setRequired(['network', 'url'])
            ->addProperty('network', (new StringType)->enum(['x', 'instagram', 'linkedin', 'facebook', 'tiktok', 'youtube', 'github', 'telegram', 'website']))
            ->addProperty('url', (new StringType)->format('uri')->pattern('^https?://')->setMax(2048));
        foreach (['CustomerResource', StoreCustomerRequest::class, UpdateCustomerRequest::class] as $name) {
            $type = $document->components->getSchema($name)?->type;
            if (! $type instanceof ObjectType) {
                continue;
            }
            $type->addProperty('phones', new SchemaKeywords((new ArrayType)->setItems(new SchemaKeywords($phone, ['additionalProperties' => false]))->setMax(5), ['x-unique-by' => 'number']));
            $type->addProperty('socials', (new ArrayType)->setItems(new SchemaKeywords($social, ['additionalProperties' => false]))->setMax(6));
        }
    }
}
