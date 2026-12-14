<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class CrossOriginTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'password';

    private const SESSION_COOKIE = 'lumen_session';

    private const FOREIGN_ORIGIN = 'http://evil.test';

    protected function setUp(): void
    {
        parent::setUp();

        config(['session.driver' => 'database']);
    }

    public static function localOrigins(): array
    {
        return [
            'vite dev server' => ['http://localhost:5173'],
            'loopback ip' => ['http://127.0.0.1:3000'],
            'api origin' => ['http://localhost:8080'],
        ];
    }

    #[DataProvider('localOrigins')]
    public function test_should_allow_credentialed_preflight_when_origin_is_local(string $origin): void
    {
        $this->preflight($origin)
            ->assertNoContent()
            ->assertHeader('Access-Control-Allow-Origin', $origin)
            ->assertHeader('Access-Control-Allow-Credentials', 'true');
    }

    public function test_should_not_allow_preflight_when_origin_is_foreign(): void
    {
        $this->preflight(self::FOREIGN_ORIGIN)->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    #[DataProvider('localOrigins')]
    public function test_should_keep_session_when_spa_calls_from_local_origin(string $origin): void
    {
        $user = User::factory()->create();

        $this->resumeSession($origin, $this->logIn($user, $origin))
            ->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('data.id', $user->id);
    }

    public function test_should_not_use_session_when_origin_is_foreign(): void
    {
        $user = User::factory()->create();

        $this->resumeSession(self::FOREIGN_ORIGIN, $this->logIn($user, self::FOREIGN_ORIGIN))
            ->getJson('/api/me')
            ->assertUnauthorized();
    }

    private function preflight(string $origin): TestResponse
    {
        return $this->call('OPTIONS', '/api/products', server: [
            'HTTP_ORIGIN' => $origin,
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'x-xsrf-token',
        ]);
    }

    private function logIn(User $user, string $origin): string
    {
        $this->withHeader('Origin', $origin)
            ->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])
            ->assertNoContent();

        return session()->getId();
    }

    private function resumeSession(string $origin, string $sessionId): static
    {
        $this->app['auth']->forgetGuards();
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');

        return $this->withHeader('Origin', $origin)->withCredentials()->withCookie(self::SESSION_COOKIE, $sessionId);
    }
}
