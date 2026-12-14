<?php

return [

    'paths' => ['api/*', 'sanctum/csrf-cookie', 'login', 'logout'],

    'allowed_methods' => ['*'],

    'allowed_origins' => array_values(array_filter(explode(',', (string) env('CORS_ALLOWED_ORIGINS', '')))),

    'allowed_origins_patterns' => ['#^http://localhost(:\d+)?$#', '#^http://127\.0\.0\.1(:\d+)?$#'],

    'allowed_headers' => ['*'],

    'exposed_headers' => ['Precognition', 'Precognition-Success', 'Vary', 'Location'],

    'max_age' => 0,

    'supports_credentials' => true,

];
