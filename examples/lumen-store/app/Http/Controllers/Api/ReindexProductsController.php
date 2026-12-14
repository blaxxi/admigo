<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ReindexProductsRequest;
use App\Http\Resources\JobOperationResource;
use App\Jobs\ReindexProducts;
use App\Models\JobOperation;
use App\Models\Product;
use Dedoc\Scramble\Attributes\Response;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Attributes\Controllers\Authorize;
use Throwable;

final class ReindexProductsController extends Controller
{
    #[Response(202, 'Product indexing accepted', type: 'array{job: JobOperationResource}')]
    #[Authorize('reindex', Product::class)]
    public function __invoke(ReindexProductsRequest $request): JsonResponse
    {
        $operation = JobOperation::query()->create([]);
        try {
            ReindexProducts::dispatch($operation->id);
        } catch (Throwable $exception) {
            (new ReindexProducts($operation->id))->failed($exception);
            throw $exception;
        }

        return response()->json(['job' => JobOperationResource::make($operation)], 202)->header('Location', $operation->url());
    }
}
