<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Enums\ProductStatus;
use App\Support\Money;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProductResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'display_name' => (string) $this->name['en'],
            'description' => $this->description,
            'price' => Money::fromCents($this->price_cents),
            'units_sold' => $this->resource->unitsSold(),
            'revenue' => Money::fromCents($this->resource->revenueCents()),
            'status' => $this->status,
            'rating' => $this->rating,
            'category_id' => $this->category_id,
            'category' => CategoryResource::make($this->whenLoaded('category')),
            'image_url' => $this->imageUrl(),
            'images' => ProductImageResource::collection($this->images),
            'tags' => ProductTagResource::collection($this->tags),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            'meta' => $this->when($this->resource->hasOrders(), fn (): array => ['rules' => $this->rules()]),
        ];
    }

    private function rules(): array
    {
        $statuses = array_map(fn (ProductStatus $status): string => $status->value, $this->resource->allowedStatuses());

        return ['status' => ['enumValues' => $statuses]];
    }
}
