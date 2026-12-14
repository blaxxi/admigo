<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Enums\PaymentMethod;
use App\Http\Resources\OrderResource;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\Combined\AnyOf;
use Dedoc\Scramble\Support\Generator\Components;
use Dedoc\Scramble\Support\Generator\Discriminator;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Reference;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\NullType;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\StringType;

final class PaymentUnionSchema implements DocumentTransformer
{
    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $components = $document->components;
        $orderSchema = class_basename(OrderResource::class);

        if (! $components->hasSchema($orderSchema)) {
            return;
        }

        $payment = $this->registerUnion($components);

        $components->getSchema($orderSchema)->type->addProperty(
            'payment',
            (new AnyOf)->setItems([$payment, new NullType]),
        );
    }

    private function registerUnion(Components $components): Reference
    {
        $variants = [
            PaymentMethod::Card->value => $components->addSchema('CardPayment', $this->variant(PaymentMethod::Card, [
                'brand' => new StringType,
                'last4' => (new StringType)->pattern('^\d{4}$'),
            ])),
            PaymentMethod::Invoice->value => $components->addSchema('InvoicePayment', $this->variant(PaymentMethod::Invoice, [
                'number' => new StringType,
                'due_on' => (new StringType)->format('date'),
            ])),
        ];

        $union = (new OneOf(array_values($variants)))->setDiscriminator(new Discriminator(
            'method',
            array_map(fn (Reference $variant): string => $variant->getUri(), $variants),
        ));

        return $components->addSchema('Payment', Schema::fromType($union));
    }

    private function variant(PaymentMethod $method, array $properties): Schema
    {
        $type = (new ObjectType)->addProperty('method', (new StringType)->enum([$method->value]));

        foreach ($properties as $name => $property) {
            $type->addProperty($name, $property);
        }

        return Schema::fromType($type->setRequired(['method', ...array_keys($properties)]));
    }
}
