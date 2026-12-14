<?php

declare(strict_types=1);

namespace App\OpenApi;

use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Reference;
use Dedoc\Scramble\Support\Generator\RequestBodyObject;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\Type;

final class MultipartBodies implements DocumentTransformer
{
    private const MULTIPART = 'multipart/form-data';

    private const JSON = 'application/json';

    private const BINARY = 'binary';

    private const SPOOFED_METHODS = ['put', 'patch'];

    private const SPOOFING_NOTE = 'Send as POST with _method=%s; PHP does not parse multipart %s bodies.';

    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        foreach ($document->paths as $path) {
            foreach ($path->operations as $operation) {
                $body = $operation->requestBodyObject;

                if (! $body instanceof RequestBodyObject || ! isset($body->content[self::MULTIPART])) {
                    continue;
                }

                $this->addJsonContent($body);
                $this->describeMethodSpoofing($body, $operation->method);
            }
        }
    }

    private function describeMethodSpoofing(RequestBodyObject $body, string $method): void
    {
        if (in_array($method, self::SPOOFED_METHODS, true)) {
            $method = strtoupper($method);
            $body->description(sprintf(self::SPOOFING_NOTE, $method, $method));
        }
    }

    private function addJsonContent(RequestBodyObject $body): void
    {
        if (isset($body->content[self::JSON])) {
            return;
        }

        $schema = $body->getContent(self::MULTIPART)->schema;
        $type = ($schema instanceof Reference ? $schema->resolve() : $schema)?->type;

        if (! $type instanceof ObjectType) {
            return;
        }

        $body->setContent(self::JSON, Schema::fromType($this->withoutBinaryFields($type)));
    }

    private function withoutBinaryFields(ObjectType $type): ObjectType
    {
        $json = $type->clone();
        $binaryFields = array_keys(array_filter(
            $json->properties,
            fn (?Type $property): bool => $property?->format === self::BINARY,
        ));

        $json->properties = array_diff_key($json->properties, array_flip($binaryFields));

        return $json->setRequired(array_values(array_diff($json->required, $binaryFields)));
    }
}
