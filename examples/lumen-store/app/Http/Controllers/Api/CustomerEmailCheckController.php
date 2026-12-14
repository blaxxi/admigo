<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\CheckCustomerEmailRequest;
use App\Models\Customer;
use Illuminate\Http\Response;
use Illuminate\Routing\Attributes\Controllers\Authorize;

final class CustomerEmailCheckController extends Controller
{
    #[Authorize('update', Customer::class)]
    public function __invoke(CheckCustomerEmailRequest $request): Response
    {
        return response()->noContent();
    }
}
