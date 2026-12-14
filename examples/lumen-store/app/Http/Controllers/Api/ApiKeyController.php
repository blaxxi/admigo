<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ListApiKeysRequest;
use App\Http\Requests\StoreApiKeyRequest;
use App\Http\Resources\ApiKeyResource;
use App\Models\ApiKey;
use App\Queries\SearchFilter;
use Dedoc\Scramble\Attributes\Response as DocumentedResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Routing\Attributes\Controllers\Authorize;
use Illuminate\Support\Str;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

final class ApiKeyController extends Controller
{
    #[Authorize('viewAny', ApiKey::class)]
    public function index(ListApiKeysRequest $request): JsonResponse
    {
        $keys = QueryBuilder::for(ApiKey::class)->allowedFilters(AllowedFilter::exact('id'), SearchFilter::on('name'))->allowedSorts('id', 'name', 'created_at')->defaultSort('-id')->paginate($request->perPage())->withQueryString();

        return ApiKeyResource::collection($keys)->response()->header('Cache-Control', 'no-store');
    }

    #[DocumentedResponse(201, 'API key created; the token is shown only once', type: 'array{api_key: ApiKeyResource, token: string}')]
    #[Authorize('create', ApiKey::class)]
    public function store(StoreApiKeyRequest $request): JsonResponse
    {
        $token = 'lumen_'.Str::random(48);
        $key = ApiKey::query()->create(['name' => $request->validated('name'), 'token_hash' => hash('sha256', $token), 'last4' => substr($token, -4)]);

        return response()->json(['api_key' => ApiKeyResource::make($key), 'token' => $token], 201)->header('Cache-Control', 'no-store');
    }

    #[Authorize('delete', 'api_key')]
    public function destroy(ApiKey $api_key): Response
    {
        $api_key->delete();

        return response()->noContent()->header('Cache-Control', 'no-store');
    }
}
