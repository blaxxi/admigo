<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class CustomersApiTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsAdmin();
    }

    public function test_should_list_customers_with_pagination_meta(): void
    {
        Customer::factory()->count(4)->create();

        $this->getJson('/api/customers?per_page=3')
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('meta.total', 4)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonStructure(['data' => [['id', 'name', 'email', 'phone', 'created_at']]]);
    }

    public function test_should_match_email_when_searching(): void
    {
        $match = Customer::factory()->create(['email' => 'ada@lovelace.test']);
        Customer::factory()->create(['email' => 'grace@hopper.test']);

        $this->getJson('/api/customers?filter[search]=lovelace')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $match->id);
    }

    public function test_should_store_customer_when_payload_is_valid(): void
    {
        $this->postJson('/api/customers', ['name' => 'Ada Lovelace', 'email' => 'ada@lovelace.test'])
            ->assertCreated()
            ->assertJsonPath('data.email', 'ada@lovelace.test')
            ->assertJsonPath('data.phone', null);
    }

    public function test_should_return_email_error_when_email_is_taken(): void
    {
        Customer::factory()->create(['email' => 'ada@lovelace.test']);

        $this->postJson('/api/customers', ['name' => 'Ada', 'email' => 'ada@lovelace.test'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email']);
    }

    public function test_should_keep_own_email_when_updating(): void
    {
        $customer = Customer::factory()->create(['email' => 'ada@lovelace.test']);

        $this->putJson("/api/customers/{$customer->id}", ['email' => 'ada@lovelace.test', 'phone' => '+44 20 7946 0000'])
            ->assertOk()
            ->assertJsonPath('data.phone', '+44 20 7946 0000');
    }

    public function test_should_delete_customer_without_orders(): void
    {
        $customer = Customer::factory()->create();

        $this->deleteJson("/api/customers/{$customer->id}")->assertNoContent();

        $this->assertModelMissing($customer);
    }

    public function test_should_conflict_when_deleting_customer_with_orders(): void
    {
        $customer = Customer::factory()->create();
        Order::factory()->for($customer)->create();

        $this->deleteJson("/api/customers/{$customer->id}")
            ->assertConflict()
            ->assertJsonPath('message', 'Customer has orders and cannot be deleted.');
    }
}
