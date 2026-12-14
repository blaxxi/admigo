<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\Role;
use App\Jobs\ReindexProducts;
use App\Models\ApiKey;
use App\Models\JobOperation;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class OperationsApiTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->actingAsAdmin();
    }

    public function test_reindex_runs_on_database_queue_and_exposes_progress(): void
    {
        config(['queue.default' => 'database']);
        Product::factory()->count(3)->create();
        $response = $this->postJson('/api/products/reindex')->assertStatus(202)->assertJsonPath('job.status', 'queued')->assertJsonPath('job.progress', 0);
        $url = $response->json('job.url');
        $response->assertHeader('Location', $url);
        $this->assertSame(1, DB::table('jobs')->count());
        $this->getJson($url)->assertOk()->assertJsonPath('job.status', 'queued')->assertJsonPath('job.result', null);
        Artisan::call('queue:work', ['--once' => true, '--tries' => 1]);
        $this->getJson($url)->assertOk()->assertJsonPath('job.status', 'succeeded')->assertJsonPath('job.progress', 100)->assertJsonPath('job.result.indexed', 3);
        $this->assertSame(0, DB::table('jobs')->count());
    }

    public function test_reindex_is_deterministic_in_sync_mode_and_tracks_failure(): void
    {
        Product::factory()->count(2)->create();
        $first = $this->postJson('/api/products/reindex')->assertStatus(202)->json('job.id');
        $second = $this->postJson('/api/products/reindex')->assertStatus(202)->json('job.id');
        $this->assertSame(JobOperation::findOrFail($first)->result, JobOperation::findOrFail($second)->result);
        $job = JobOperation::query()->create(['status' => 'running', 'progress' => 50, 'message' => 'Indexing products']);
        (new ReindexProducts($job->id))->failed(new RuntimeException('Database password should not leak'));
        $this->getJson("/api/jobs/{$job->id}")->assertOk()->assertJsonPath('job.status', 'failed')->assertJsonPath('job.progress', 50)->assertJsonPath('job.message', 'Product indexing failed. Please try again.')->assertJsonPath('job.result', null);
        foreach ([Role::Manager, Role::Support] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/products/reindex')->assertForbidden();
            $this->getJson("/api/jobs/{$first}")->assertOk();
        }
        $this->getJson('/api/jobs/missing')->assertNotFound();
    }

    public function test_api_keys_disclose_only_once_and_revoke(): void
    {
        $response = $this->postJson('/api/api-keys', ['name' => 'Warehouse integration'])->assertCreated();
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $token = $response->json('token');
        $id = $response->json('api_key.id');
        $response->assertJsonPath('api_key.last4', substr($token, -4))->assertJsonMissingPath('api_key.token_hash');
        $key = ApiKey::findOrFail($id);
        $this->assertSame(hash('sha256', $token), $key->token_hash);
        $this->assertStringNotContainsString($token, json_encode(DB::table('api_keys')->first()));
        $this->getJson('/api/api-keys')->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonMissingPath('data.0.token')->assertJsonMissingPath('data.0.token_hash');
        $this->postJson('/api/api-keys', ['name' => ''])->assertUnprocessable()->assertJsonValidationErrors('name');
        foreach ([Role::Manager, Role::Support] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/api-keys', ['name' => 'Forbidden'])->assertForbidden();
            $this->getJson('/api/api-keys')->assertForbidden();
            $this->deleteJson("/api/api-keys/{$id}")->assertForbidden();
        }
        $this->actingAsAdmin();
        $this->deleteJson("/api/api-keys/{$id}")->assertNoContent();
        $this->assertModelMissing($key);
        $this->deleteJson("/api/api-keys/{$id}")->assertNotFound();
    }

    public function test_order_transition_matrix_and_permissions(): void
    {
        $allowed = ['pending' => ['paid', 'cancelled'], 'paid' => ['shipped', 'refunded'], 'shipped' => ['refunded']];
        foreach (OrderStatus::cases() as $from) {
            foreach (OrderStatus::cases() as $to) {
                $order = Order::factory()->create(['status' => $from]);
                $response = $this->patchJson("/api/orders/{$order->id}", ['status' => $to->value]);
                if (in_array($to->value, $allowed[$from->value] ?? [], true)) {
                    $response->assertOk()->assertJsonPath('data.status', $to->value);
                    if ($to === OrderStatus::Refunded) {
                        $this->assertSame($order->total_cents, $order->fresh()->refunded_cents);
                        $this->assertSame($order->total_cents, $order->refunds()->sum('amount_cents'));
                    }
                } else {
                    $response->assertUnprocessable()->assertJsonPath('code', 'invalid_order_transition')->assertJsonValidationErrors('status');
                    $this->assertSame($from, $order->fresh()->status);
                }
            }
        }
        $order = Order::factory()->create(['status' => OrderStatus::Pending]);
        $this->patchJson("/api/orders/{$order->id}", ['status' => 'nonsense'])->assertUnprocessable()->assertJsonPath('code', 'invalid_order_transition');
        $this->actingAsRole(Role::Support);
        $this->patchJson("/api/orders/{$order->id}", ['status' => 'paid'])->assertForbidden();
        $this->actingAsRole(Role::Manager);
        $this->patchJson("/api/orders/{$order->id}", ['status' => 'paid'])->assertOk();
    }
}
