<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Http\Requests\StoreProductImageRequest;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\Header;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Reference;
use Dedoc\Scramble\Support\Generator\Response;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\IntegerType;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\StringType;

final class OperationSchemas implements DocumentTransformer
{
    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $job = $document->components->getSchema('JobOperationResource')?->type;
        if ($job instanceof ObjectType) {
            $job->addProperty('progress', (new IntegerType)->setMin(0)->setMax(100));
            $job->addProperty('id', (new StringType)->format('uuid'));
            $job->addProperty('url', (new StringType)->format('uri'));
            $job->addProperty('result', (new ObjectType)->nullable(true)->setRequired(['indexed', 'checksum'])
                ->addProperty('indexed', (new IntegerType)->setMin(0))
                ->addProperty('checksum', (new StringType)->pattern('^[a-f0-9]{64}$')));
        }
        $upload = $document->components->getSchema(StoreProductImageRequest::class)?->type;
        if ($upload instanceof ObjectType) {
            $upload->addProperty('image', new SchemaKeywords((new StringType)->format('binary'), ['maxLength' => 5242880, 'x-accepted-mime-types' => ['image/jpeg', 'image/png', 'image/webp']]));
        }
        foreach ($document->paths as $path) {
            foreach ($path->operations as $operation) {
                if ($operation->operationId === 'products.images.store') {
                    unset($operation->requestBodyObject->content['application/json']);
                }
                foreach ($operation->responses as $response) {
                    if ($response instanceof Reference || ! $response instanceof Response) {
                        continue;
                    }
                    if ($operation->operationId === 'products.reindex' && $response->code === 202) {
                        $response->addHeader('Location', new Header(description: 'URL to poll for job status.', required: true, schema: Schema::fromType((new StringType)->format('uri'))));
                    }
                    if (str_starts_with($operation->operationId ?? '', 'api-keys.') && $response->code < 300) {
                        $response->addHeader('Cache-Control', new Header(required: true, schema: Schema::fromType((new StringType)->pattern('(^|,\\s*)no-store(\\s*,|$)'))));
                    }
                }
            }
        }
    }
}
