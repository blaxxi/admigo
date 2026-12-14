<?php

declare(strict_types=1);

namespace App\Http\Controllers\Auth;

use App\Auth\LoginThrottle;
use App\Http\Controllers\Controller;
use App\Http\Requests\LoginRequest;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;

final class SessionController extends Controller
{
    public function __construct(private readonly LoginThrottle $throttle) {}

    public function store(LoginRequest $request): Response
    {
        $this->throttle->hit($request);

        if (! Auth::guard('web')->attempt($request->credentials())) {
            throw ValidationException::withMessages(['email' => trans('auth.failed')]);
        }

        $this->throttle->clear($request);
        $request->session()->regenerate();

        return response()->noContent();
    }

    public function destroy(Request $request): Response
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
