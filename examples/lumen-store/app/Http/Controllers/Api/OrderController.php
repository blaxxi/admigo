<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Exceptions\InvalidOrderTransition;
use App\Http\Controllers\Controller;
use App\Http\Requests\AggregateOrdersRequest;
use App\Http\Requests\ListOrdersRequest;
use App\Http\Requests\RefundOrderRequest;
use App\Http\Requests\UpdateOrderRequest;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Queries\OrderQuery;
use Dedoc\Scramble\Attributes\Response as DocumentedResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Routing\Attributes\Controllers\Authorize;

final class OrderController extends Controller
{
    #[Authorize('viewAny', Order::class)]
    public function index(ListOrdersRequest $request): AnonymousResourceCollection
    {
        $orders = OrderQuery::fromRequest($request)
            ->with(['customer', 'refunds'])
            ->paginate($request->perPage())
            ->withQueryString();

        return OrderResource::collection($orders);
    }

    #[DocumentedResponse(200, 'Aggregated orders, one bucket per group', type: 'array{data: list<array{key: string|null, value: float}>}')]
    #[Authorize('viewAny', Order::class)]
    public function aggregate(AggregateOrdersRequest $request): JsonResponse
    {
        $buckets = $request->aggregation()->run(
            OrderQuery::filtered($request)->toBase(),
            $request->metric(),
            $request->groupBy(),
        );

        return response()->json(['data' => $buckets]);
    }

    #[Authorize('view', 'order')]
    public function show(Order $order): OrderResource
    {
        return OrderResource::make($order->load(['customer', 'refunds', 'lines']));
    }

    #[DocumentedResponse(422, 'The status transition is not allowed', type: InvalidOrderTransition::SCHEMA)]
    #[Authorize('update', 'order')]
    public function update(UpdateOrderRequest $request, Order $order): OrderResource
    {
        $order->transitionTo(OrderStatus::from($request->validated('status')));

        return OrderResource::make($order->load(['customer', 'refunds', 'lines']));
    }

    #[Authorize('refund', 'order')]
    public function refund(RefundOrderRequest $request, Order $order): OrderResource
    {
        $order->refund($request->amountInCents(), $request->reason());

        return OrderResource::make($order->load(['customer', 'refunds']));
    }

    #[DocumentedResponse(200, 'JSON Schema of the refund body for this order', type: 'array{data: array<string, mixed>}')]
    #[Authorize('refund', 'order')]
    public function refundRules(Order $order): JsonResponse
    {
        return response()->json(['data' => RefundOrderRequest::jsonSchema($order)]);
    }
}
