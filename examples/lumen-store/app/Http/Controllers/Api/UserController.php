<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ListUsersRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Queries\UserQuery;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Routing\Attributes\Controllers\Authorize;

final class UserController extends Controller
{
    #[Authorize('viewAny', User::class)]
    public function index(ListUsersRequest $request): AnonymousResourceCollection
    {
        return UserResource::collection(UserQuery::fromRequest($request)->paginate($request->perPage())->withQueryString());
    }
}
