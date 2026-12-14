<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Http\Requests\ListRequest;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Parameter;

final class ListParameters implements DocumentTransformer
{
    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        foreach ($document->paths as $path) {
            foreach ($path->operations as $operation) {
                foreach ($operation->parameters as $parameter) {
                    if ($parameter instanceof Parameter && $parameter->in === 'query' && $parameter->name === 'per_page') {
                        $parameter->description(sprintf('Larger values are clamped to %d.', ListRequest::MAX_PER_PAGE));
                    }
                }
            }
        }
    }
}
