<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ProductTagsRequest;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Models\Tag;
use Illuminate\Http\Response;
use Illuminate\Routing\Attributes\Controllers\Authorize;
use Illuminate\Support\Facades\DB;

#[Authorize('update', 'product')]
final class ProductTagController extends Controller
{
    public function store(ProductTagsRequest $request, Product $product): ProductResource
    {
        $this->sync($product, $request->validated('ids'), false);

        return ProductResource::make($product->load('tags'));
    }

    public function update(ProductTagsRequest $request, Product $product): ProductResource
    {
        $this->sync($product, $request->validated('ids'), true);

        return ProductResource::make($product->load('tags'));
    }

    public function destroy(Product $product, Tag $tag): Response
    {
        DB::transaction(function () use ($product, $tag): void {
            Product::query()->lockForUpdate()->findOrFail($product->id);
            $product->tags()->detach($tag);
        });

        return response()->noContent();
    }

    private function sync(Product $product, array $ids, bool $detaching): void
    {
        DB::transaction(function () use ($product, $ids, $detaching): void {
            Product::query()->lockForUpdate()->findOrFail($product->id);
            $product->tags()->sync($ids, $detaching);
        });
    }
}
