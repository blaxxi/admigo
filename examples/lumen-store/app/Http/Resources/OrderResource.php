<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Support\Money;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class OrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'customer_id' => $this->customer_id,
            'customer' => CustomerResource::make($this->whenLoaded('customer')),
            'status' => $this->status,
            'total' => Money::fromCents($this->total_cents),
            'refunded' => Money::fromCents($this->refunded_cents),
            'refunds' => RefundResource::collection($this->whenLoaded('refunds')),
            'lines' => OrderLineResource::collection($this->whenLoaded('lines')),
            'placed_on' => $this->placed_on->toDateString(),
            'payment' => $this->payment,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
