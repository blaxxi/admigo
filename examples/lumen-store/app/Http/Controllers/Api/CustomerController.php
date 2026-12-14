<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\ResourceInUse;
use App\Http\Controllers\Controller;
use App\Http\Requests\AggregateCustomersRequest;
use App\Http\Requests\ListCustomersRequest;
use App\Http\Requests\StoreCustomerRequest;
use App\Http\Requests\UpdateCustomerRequest;
use App\Http\Resources\CustomerResource;
use App\Models\Customer;
use App\Queries\CustomerQuery;
use Dedoc\Scramble\Attributes\Response as DocumentedResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Routing\Attributes\Controllers\Authorize;

final class CustomerController extends Controller
{
    #[Authorize('viewAny', Customer::class)]
    public function index(ListCustomersRequest $request): AnonymousResourceCollection
    {
        return CustomerResource::collection(CustomerQuery::fromRequest($request)->paginate($request->perPage())->withQueryString());
    }

    #[DocumentedResponse(200, 'Aggregated customers, one bucket per group', type: 'array{data: list<array{key: string|null, value: float}>}')]
    #[Authorize('viewAny', Customer::class)]
    public function aggregate(AggregateCustomersRequest $request): JsonResponse
    {
        $buckets = $request->aggregation()->run(
            CustomerQuery::filtered($request)->toBase(),
            $request->metric(),
            $request->groupBy(),
        );

        return response()->json(['data' => $buckets]);
    }

    #[Authorize('create', Customer::class)]
    public function store(StoreCustomerRequest $request): JsonResponse
    {
        $customer = Customer::query()->create($request->validated());

        return CustomerResource::make($customer)->response()->setStatusCode(Response::HTTP_CREATED);
    }

    #[Authorize('view', 'customer')]
    public function show(Customer $customer): CustomerResource
    {
        return CustomerResource::make($customer);
    }

    #[Authorize('update', 'customer')]
    public function update(UpdateCustomerRequest $request, Customer $customer): CustomerResource
    {
        $customer->update($request->validated());

        return CustomerResource::make($customer);
    }

    #[DocumentedResponse(409, 'The resource is still referenced', type: ResourceInUse::SCHEMA)]
    #[Authorize('delete', 'customer')]
    public function destroy(Customer $customer): Response
    {
        $customer->deleteUnlessReferenced();

        return response()->noContent();
    }
}
