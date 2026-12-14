<?php

declare(strict_types=1);

namespace App\Auth;

use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class LoginThrottle
{
    private const DECAY_SECONDS = 60;

    private const MAX_PER_EMAIL_AND_IP = 5;

    private const MAX_PER_EMAIL = 20;

    public function __construct(private readonly RateLimiter $limiter) {}

    public function hit(Request $request): void
    {
        foreach ($this->limits($request) as $key => $maxAttempts) {
            $attempts = $this->limiter->hit($key, self::DECAY_SECONDS);

            if ($attempts > $maxAttempts) {
                throw new ThrottleRequestsException('Too many login attempts. Try again later.', headers: [
                    'Retry-After' => $this->limiter->availableIn($key),
                ]);
            }
        }
    }

    public function clear(Request $request): void
    {
        foreach (array_keys($this->limits($request)) as $key) {
            $this->limiter->clear($key);
        }
    }

    private function limits(Request $request): array
    {
        $email = 'login:'.hash('sha256', Str::lower((string) $request->input('email')));

        return [
            "{$email}|{$request->ip()}" => self::MAX_PER_EMAIL_AND_IP,
            $email => self::MAX_PER_EMAIL,
        ];
    }
}
