<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Http\Requests\BulkDeleteProductsRequest;
use App\Http\Requests\BulkUpdateProductsRequest;
use App\Http\Requests\RefundOrderRequest;
use App\Http\Requests\StoreProductRequest;
use App\Http\Requests\UpdateProductRequest;
use App\Support\Money;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\Components;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Types\NumberType;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;

final class RequestConstraints implements DocumentTransformer
{
    private const CENT = 0.01;

    private const IMAGE_MEDIA_TYPE = 'image/*';

    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $components = $document->components;

        foreach ([StoreProductRequest::class, UpdateProductRequest::class] as $request) {
            $this->withRequestType($components, $request, function (ObjectType $type): void {
                $this->boundPrice($type);
                $type->getProperty('image')->contentMediaType(self::IMAGE_MEDIA_TYPE);
            });
        }

        $this->withRequestType($components, BulkUpdateProductsRequest::class, function (ObjectType $type): void {
            $data = $type->getProperty('data');
            $this->boundPrice($data);
            $type->addProperty('data', new SchemaKeywords($data, ['minProperties' => 1]));
            $this->splitSelection($type);
        });

        $this->withRequestType($components, BulkDeleteProductsRequest::class, $this->splitSelection(...));

        $this->withRequestType($components, RefundOrderRequest::class, function (ObjectType $type): void {
            $type->addProperty('amount', new SchemaKeywords(
                (new NumberType)->setMax(Money::maxAmount()),
                ['exclusiveMinimum' => 0, 'multipleOf' => self::CENT],
            ));
        });
    }

    private function withRequestType(Components $components, string $request, callable $constrain): void
    {
        if ($components->hasSchema($request)) {
            $constrain($components->getSchema($request)->type);
        }
    }

    private function boundPrice(ObjectType $type): void
    {
        $type->addProperty('price', new SchemaKeywords(
            (new NumberType)->setMin(0)->setMax(Money::maxAmount()),
            ['multipleOf' => self::CENT],
        ));
    }

    private function splitSelection(ObjectType $type): void
    {
        $selection = $type->getProperty('selection');

        $byIds = (new ObjectType)
            ->addProperty('ids', $selection->getProperty('ids'))
            ->setRequired(['ids']);
        $byFilter = (new ObjectType)
            ->addProperty('filter', $selection->getProperty('filter'))
            ->addProperty('except', $selection->getProperty('except'))
            ->setRequired(['filter']);

        $type->addProperty('selection', new OneOf([$byIds, $byFilter]));
    }
}
