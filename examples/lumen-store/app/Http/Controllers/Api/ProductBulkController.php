<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Bulk\BulkResult;
use App\Bulk\SelectionResolver;
use App\Enums\ProductStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\BulkArchiveProductsRequest;
use App\Http\Requests\BulkDeleteProductsRequest;
use App\Http\Requests\BulkUpdateProductsRequest;
use App\Models\Product;
use App\Products\ProductImages;
use App\Queries\ProductQuery;
use Dedoc\Scramble\Attributes\Response;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Attributes\Controllers\Authorize;

#[Authorize('bulk', Product::class)]
final class ProductBulkController extends Controller
{
    private const MISSING_MESSAGE = 'Product not found.';

    public function __construct(
        private readonly SelectionResolver $selections,
        private readonly ProductImages $images,
    ) {}

    public function archive(BulkArchiveProductsRequest $request): JsonResponse
    {
        $archived = Product::query()
            ->whereKey($request->ids())
            ->update(['status' => ProductStatus::Archived]);

        return response()->json(['archived' => $archived]);
    }

    #[Response(200, 'Per-row outcome', type: BulkResult::SCHEMA)]
    public function update(BulkUpdateProductsRequest $request): JsonResponse
    {
        $attributes = $request->productAttributes();
        $products = $this->selections->resolve($request->selection(), ProductQuery::fromFilters(...));

        return $this->respond(BulkResult::run($products, self::MISSING_MESSAGE, fn (Product $product) => $product->update($attributes)));
    }

    #[Response(200, 'Per-row outcome', type: BulkResult::SCHEMA)]
    public function destroy(BulkDeleteProductsRequest $request): JsonResponse
    {
        $products = $this->selections->resolve($request->selection(), ProductQuery::fromFilters(...));

        return $this->respond(BulkResult::run($products, self::MISSING_MESSAGE, function (Product $product): void {
            $this->images->destroy($product);
        }));
    }

    private function respond(BulkResult $result): JsonResponse
    {
        return response()->json(['succeeded' => $result->succeeded, 'failed' => $result->failed]);
    }
}
