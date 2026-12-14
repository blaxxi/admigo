<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\ResourceInUse;
use App\Http\Controllers\Controller;
use App\Http\Requests\AggregateProductsRequest;
use App\Http\Requests\ListProductsRequest;
use App\Http\Requests\StoreProductRequest;
use App\Http\Requests\UpdateProductRequest;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Products\ProductImages;
use App\Queries\ProductQuery;
use Dedoc\Scramble\Attributes\Response as DocumentedResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Routing\Attributes\Controllers\Authorize;

final class ProductController extends Controller
{
    public function __construct(private readonly ProductImages $images) {}

    #[Authorize('viewAny', Product::class)]
    public function index(ListProductsRequest $request): AnonymousResourceCollection
    {
        $products = ProductQuery::fromRequest($request)
            ->with('category')
            ->withExists('orders')
            ->paginate($request->perPage())
            ->withQueryString();

        return ProductResource::collection($products);
    }

    #[DocumentedResponse(200, 'Aggregated products, one bucket per group', type: 'array{data: list<array{key: string|null, value: float}>}')]
    #[Authorize('viewAny', Product::class)]
    public function aggregate(AggregateProductsRequest $request): JsonResponse
    {
        $buckets = $request->aggregation()->run(
            ProductQuery::filtered($request)->toBase(),
            $request->metric(),
            $request->groupBy(),
        );

        return response()->json(['data' => $buckets]);
    }

    #[Authorize('create', Product::class)]
    public function store(StoreProductRequest $request): JsonResponse
    {
        $product = new Product($request->productAttributes());
        $this->images->saveWith($product, $request->file('image'));

        return ProductResource::make($product->load('category'))->response()->setStatusCode(Response::HTTP_CREATED);
    }

    #[Authorize('view', 'product')]
    public function show(Product $product): ProductResource
    {
        return ProductResource::make($product->load('category'));
    }

    #[Authorize('update', 'product')]
    public function update(UpdateProductRequest $request, Product $product): ProductResource
    {
        $product->fill($request->productAttributes());
        $this->images->saveWith($product, $request->file('image'));

        return ProductResource::make($product->load('category'));
    }

    #[DocumentedResponse(409, 'The resource is still referenced', type: ResourceInUse::SCHEMA)]
    #[Authorize('delete', 'product')]
    public function destroy(Product $product): Response
    {
        $this->images->destroy($product);

        return response()->noContent();
    }
}
