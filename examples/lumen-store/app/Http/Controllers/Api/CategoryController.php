<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ListCategoriesRequest;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use App\Queries\CategoryQuery;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

final class CategoryController extends Controller
{
    public function index(ListCategoriesRequest $request): AnonymousResourceCollection
    {
        return CategoryResource::collection(CategoryQuery::fromRequest($request)->paginate($request->perPage())->withQueryString());
    }

    public function show(Category $category): CategoryResource
    {
        return CategoryResource::make($category);
    }
}
