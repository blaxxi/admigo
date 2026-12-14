<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\JobOperationResource;
use App\Models\JobOperation;
use Dedoc\Scramble\Attributes\Response;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Attributes\Controllers\Authorize;

final class JobController extends Controller
{
    #[Response(200, 'Product indexing status', type: 'array{job: JobOperationResource}')]
    #[Authorize('view', 'job')]
    public function show(JobOperation $job): JsonResponse
    {
        return response()->json(['job' => JobOperationResource::make($job)]);
    }
}
