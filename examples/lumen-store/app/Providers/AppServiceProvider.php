<?php

declare(strict_types=1);

namespace App\Providers;

use App\OpenApi\CustomerContactsSchema;
use App\OpenApi\ListParameters;
use App\OpenApi\MultipartBodies;
use App\OpenApi\OperationSchemas;
use App\OpenApi\PaymentUnionSchema;
use App\OpenApi\PropertyFormats;
use App\OpenApi\ReadOnlyProperties;
use App\OpenApi\RequestConstraints;
use App\OpenApi\SanctumSecurity;
use App\OpenApi\TranslatableFields;
use App\OpenApi\UserSchema;
use Dedoc\Scramble\Scramble;
use Illuminate\Support\ServiceProvider;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void {}

    public function boot(): void
    {
        Scramble::configure()->withDocumentTransformers([
            SanctumSecurity::class,
            UserSchema::class,
            PaymentUnionSchema::class,
            PropertyFormats::class,
            ReadOnlyProperties::class,
            TranslatableFields::class,
            CustomerContactsSchema::class,
            RequestConstraints::class,
            MultipartBodies::class,
            OperationSchemas::class,
            ListParameters::class,
        ]);
    }
}
