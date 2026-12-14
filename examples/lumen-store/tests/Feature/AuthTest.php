<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\ActsAsStaff;
use Tests\Support\EnforcedRequestForgery;
use Tests\TestCase;

final class AuthTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    private const PASSWORD = 'password';

    private const FRONTEND_ORIGIN = 'http://localhost:8080';

    public static function roles(): array
    {
        return array_map(fn (Role $role): array => [$role], Role::cases());
    }

    public function test_should_return_unauthorized_json_when_calling_api_without_session(): void
    {
        $this->getJson('/api/products')
            ->assertUnauthorized()
            ->assertJsonPath('message', 'Unauthenticated.');
    }

    public function test_should_return_unauthorized_json_when_calling_api_without_accept_header(): void
    {
        $this->get('/api/products')->assertUnauthorized()->assertJsonPath('message', 'Unauthenticated.');
    }

    public function test_should_return_unauthorized_when_requesting_me_without_session(): void
    {
        $this->getJson('/api/me')->assertUnauthorized();
    }

    #[DataProvider('roles')]
    public function test_should_log_in_and_expose_role_when_credentials_are_valid(Role $role): void
    {
        $user = User::factory()->role($role)->create();

        $this->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertNoContent();

        $this->withHeader('Origin', self::FRONTEND_ORIGIN)
            ->getJson('/api/me')
            ->assertOk()
            ->assertExactJson(['data' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $role->value,
                'permissions' => $role->permissions(),
            ]]);
    }

    public function test_should_return_validation_error_when_password_is_wrong(): void
    {
        $user = User::factory()->create();

        $this->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');
        $this->assertGuest();
    }

    public function test_should_return_validation_errors_when_credentials_are_missing(): void
    {
        $this->postJson('/login', [])->assertUnprocessable()->assertJsonValidationErrors(['email', 'password']);
    }

    public function test_should_throttle_when_login_fails_repeatedly(): void
    {
        $user = User::factory()->create();

        foreach (range(1, 5) as $attempt) {
            $this->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }

        $this->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])
            ->assertTooManyRequests()
            ->assertJsonStructure(['message']);
    }

    public function test_should_throttle_regardless_of_email_case_when_login_fails_repeatedly(): void
    {
        $user = User::factory()->create(['email' => 'ada@lovelace.test']);

        foreach (range(1, 5) as $attempt) {
            $this->postJson('/login', ['email' => $attempt % 2 === 0 ? 'ADA@lovelace.test' : $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }

        $this->postJson('/login', ['email' => 'Ada@Lovelace.test', 'password' => self::PASSWORD])->assertTooManyRequests();
    }

    public function test_should_send_retry_after_when_throttled(): void
    {
        $user = User::factory()->create();

        foreach (range(1, 5) as $attempt) {
            $this->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }

        $retryAfter = (int) $this->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])
            ->assertTooManyRequests()
            ->headers->get('Retry-After');
        $this->assertGreaterThan(0, $retryAfter);
        $this->assertLessThanOrEqual(60, $retryAfter);
    }

    public function test_should_keep_limits_independent_when_same_email_comes_from_other_ip(): void
    {
        $user = User::factory()->create();

        foreach (range(1, 5) as $attempt) {
            $this->fromIp('10.0.0.1')->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }

        $this->fromIp('10.0.0.1')->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])->assertTooManyRequests();
        $this->fromIp('10.0.0.2')->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertNoContent();
    }

    public function test_should_throttle_email_across_ips_when_ceiling_is_reached(): void
    {
        $user = User::factory()->create();

        foreach (range(1, 20) as $attempt) {
            $this->fromIp('10.0.1.'.$attempt)->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }

        $this->fromIp('10.0.2.1')
            ->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])
            ->assertTooManyRequests();
    }

    public function test_should_key_limits_by_email_hash_when_login_fails(): void
    {
        $this->postJson('/login', ['email' => 'Secret@lumen.test', 'password' => 'wrong'])->assertUnprocessable();

        $emailKey = 'login:'.hash('sha256', 'secret@lumen.test');
        $this->assertSame(1, RateLimiter::attempts($emailKey));
        $this->assertSame(1, RateLimiter::attempts("{$emailKey}|127.0.0.1"));
    }

    public function test_should_not_throttle_other_accounts_when_one_email_is_locked(): void
    {
        $locked = User::factory()->create();
        $other = User::factory()->create();

        foreach (range(1, 5) as $attempt) {
            $this->postJson('/login', ['email' => $locked->email, 'password' => 'wrong'])->assertUnprocessable();
        }

        $this->postJson('/login', ['email' => $other->email, 'password' => self::PASSWORD])->assertNoContent();
    }

    public function test_should_count_only_failed_attempts_when_logging_in(): void
    {
        $user = User::factory()->create();

        foreach (range(1, 8) as $attempt) {
            $this->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertNoContent();
        }
    }

    public function test_should_clear_failures_when_login_succeeds(): void
    {
        $user = User::factory()->create();

        foreach (range(1, 4) as $attempt) {
            $this->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }
        $this->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertNoContent();

        foreach (range(1, 4) as $attempt) {
            $this->postJson('/login', ['email' => $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }
    }

    public function test_should_answer_json_when_login_fails_without_accept_header(): void
    {
        $user = User::factory()->create();

        $this->post('/login', ['email' => $user->email, 'password' => 'wrong'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');
    }

    public function test_should_answer_json_419_when_csrf_token_is_missing_without_accept_header(): void
    {
        $this->app->bind(PreventRequestForgery::class, EnforcedRequestForgery::class);

        $this->post('/login', ['email' => 'ada@lovelace.test', 'password' => self::PASSWORD])
            ->assertStatus(419)
            ->assertJsonStructure(['message']);
        $this->post('/logout')->assertStatus(419)->assertJsonStructure(['message']);
    }

    public function test_should_answer_json_when_throttled_without_accept_header(): void
    {
        $user = User::factory()->create();

        foreach (range(1, 5) as $attempt) {
            $this->post('/login', ['email' => $user->email, 'password' => 'wrong'])->assertUnprocessable();
        }

        $this->post('/login', ['email' => $user->email, 'password' => 'wrong'])
            ->assertTooManyRequests()
            ->assertJsonStructure(['message']);
    }

    public function test_should_default_new_users_to_support_role(): void
    {
        $this->assertSame(Role::Support, User::factory()->create()->fresh()->role);
        $this->assertSame(Role::Support, User::query()->create(['name' => 'Eve', 'email' => 'eve@lumen.test', 'password' => 'secret'])->fresh()->role);
    }

    public function test_should_regenerate_session_when_logging_in(): void
    {
        $user = User::factory()->create();
        $this->startSession();
        $before = session()->getId();

        $this->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertNoContent();

        $this->assertNotSame($before, session()->getId());
    }

    public function test_should_log_out_and_invalidate_session_when_logging_out(): void
    {
        $user = User::factory()->create();
        $this->postJson('/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertNoContent();
        $before = session()->getId();

        $this->postJson('/logout')->assertNoContent();

        $this->assertGuest();
        $this->assertNotSame($before, session()->getId());
    }

    public function test_should_issue_csrf_cookie_when_requesting_it(): void
    {
        $this->get('/sanctum/csrf-cookie')->assertNoContent()->assertCookie('XSRF-TOKEN');
    }

    private function fromIp(string $ip): static
    {
        return $this->withServerVariables(['REMOTE_ADDR' => $ip]);
    }
}
