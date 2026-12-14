<?php

declare(strict_types=1);

namespace App\OpenApi;

use Dedoc\Scramble\Contracts\DocumentTransformer;
use Dedoc\Scramble\OpenApiContext;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\SecurityScheme;

final class SanctumSecurity implements DocumentTransformer
{
    public function handle(OpenApi $document, OpenApiContext $context): void
    {
        $document->secure(
            SecurityScheme::apiKey('cookie', (string) config('session.cookie'))
                ->as('sanctum')
                ->setDescription('Sanctum SPA session. Fetch /sanctum/csrf-cookie first and send its XSRF-TOKEN value as the X-XSRF-TOKEN header on state-changing requests.'),
        );
    }
}
