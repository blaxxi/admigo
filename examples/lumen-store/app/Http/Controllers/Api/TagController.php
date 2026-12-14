<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ListTagsRequest;
use App\Http\Requests\StoreTagRequest;
use App\Http\Requests\UpdateTagRequest;
use App\Http\Resources\TagResource;
use App\Models\Tag;
use App\Queries\SearchFilter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Routing\Attributes\Controllers\Authorize;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

final class TagController extends Controller
{
    #[Authorize('viewAny', Tag::class)]
    public function index(ListTagsRequest $request): AnonymousResourceCollection
    {
        return TagResource::collection(QueryBuilder::for(Tag::class)->allowedFilters(AllowedFilter::exact('id'), SearchFilter::on('name'))->allowedSorts('id', 'name')->defaultSort('id')->paginate($request->perPage())->withQueryString());
    }

    #[Authorize('create', Tag::class)]
    public function store(StoreTagRequest $request): JsonResponse
    {
        return TagResource::make(Tag::query()->create($request->validated()))->response()->setStatusCode(201);
    }

    #[Authorize('view', 'tag')]
    public function show(Tag $tag): TagResource
    {
        return TagResource::make($tag);
    }

    #[Authorize('update', 'tag')]
    public function update(UpdateTagRequest $request, Tag $tag): TagResource
    {
        $tag->update($request->validated());

        return TagResource::make($tag);
    }

    #[Authorize('delete', 'tag')]
    public function destroy(Tag $tag): Response
    {
        $tag->delete();

        return response()->noContent();
    }
}
