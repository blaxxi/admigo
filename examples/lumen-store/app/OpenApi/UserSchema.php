<?php

declare(strict_types=1);

namespace App\OpenApi;

use App\Enums\Role;
use App\Http\Resources\UserResource;
use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\ArrayType;
use Dedoc\Scramble\Support\Generator\Types\StringType;

final class UserSchema implements DocumentTransformer
{
    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $components = $document->components;
        $userSchema = class_basename(UserResource::class);

        if (! $components->hasSchema($userSchema)) {
            return;
        }

        $role = $components->addSchema(
            class_basename(Role::class),
            Schema::fromType((new StringType)->enum(array_column(Role::cases(), 'value'))),
        );

        $type = $components->getSchema($userSchema)->type;
        $type->addProperty('role', $role);
        $type->addProperty('permissions', (new ArrayType)->setItems(new StringType));
    }
}
