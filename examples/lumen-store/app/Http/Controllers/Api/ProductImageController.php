<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\OrderProductImagesRequest;
use App\Http\Requests\StoreProductImageRequest;
use App\Http\Resources\ProductImageResource;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Models\ProductImage;
use App\Products\ProductImages;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Routing\Attributes\Controllers\Authorize;

#[Authorize('update', 'product')]
final class ProductImageController extends Controller
{
    public function __construct(private readonly ProductImages $images) {}

    public function store(StoreProductImageRequest $request, Product $product): JsonResponse
    {
        return ProductImageResource::make($this->images->add($product, $request->file('image')))->response()->setStatusCode(201);
    }

    public function order(OrderProductImagesRequest $request, Product $product): ProductResource
    {
        $this->images->reorder($product, $request->validated('ids'));

        return ProductResource::make($product);
    }

    public function destroy(Product $product, ProductImage $image): Response
    {
        abort_unless($image->product_id === $product->id, 404);
        $this->images->remove($product, $image);

        return response()->noContent();
    }
}
