<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\Role;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class RolesTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    public function test_should_grant_every_permission_when_admin(): void
    {
        $this->assertSame([
            'products.view',
            'products.create',
            'products.update',
            'products.delete',
            'products.bulk',
            'customers.view',
            'customers.create',
            'customers.update',
            'customers.delete',
            'orders.view',
            'orders.refund',
            'tags.view',
            'tags.manage',
            'orders.update',
            'products.reindex',
            'jobs.view',
            'api-keys.manage',
            'users.manage',
        ], Role::Admin->permissions());
    }

    public function test_should_grant_shop_permissions_without_user_management_when_manager(): void
    {
        $permissions = Role::Manager->permissions();

        $this->assertNotContains('users.manage', $permissions);
        $this->assertContains('products.delete', $permissions);
        $this->assertContains('products.bulk', $permissions);
        $this->assertContains('orders.refund', $permissions);
        $this->assertCount(15, $permissions);
    }

    public function test_should_grant_only_read_permissions_when_support(): void
    {
        $this->assertSame(['products.view', 'customers.view', 'orders.view', 'tags.view', 'jobs.view'], Role::Support->permissions());
    }

    public function test_should_forbid_deleting_product_when_support(): void
    {
        $this->actingAsRole(Role::Support);
        $product = Product::factory()->create();

        $this->deleteJson("/api/products/{$product->id}")->assertForbidden();
        $this->assertModelExists($product);
    }

    public function test_should_forbid_every_bulk_endpoint_when_support(): void
    {
        $this->actingAsRole(Role::Support);
        $product = Product::factory()->create();
        $selection = ['ids' => [$product->id]];

        $this->postJson('/api/products/bulk-archive', ['ids' => [$product->id]])->assertForbidden();
        $this->postJson('/api/products/bulk-update', ['selection' => $selection, 'data' => ['status' => 'archived']])->assertForbidden();
        $this->postJson('/api/products/bulk-delete', ['selection' => $selection])->assertForbidden();
    }

    public function test_should_forbid_creating_and_updating_products_when_support(): void
    {
        $this->actingAsRole(Role::Support);
        $product = Product::factory()->create();

        $this->postJson('/api/products', [])->assertForbidden();
        $this->putJson("/api/products/{$product->id}", ['name' => 'Renamed'])->assertForbidden();
    }

    public function test_should_allow_reading_but_not_updating_customers_when_support(): void
    {
        $this->actingAsRole(Role::Support);
        $customer = Customer::factory()->create();

        $this->getJson('/api/customers')->assertOk();
        $this->getJson("/api/customers/{$customer->id}")->assertOk();
        $this->putJson("/api/customers/{$customer->id}", ['name' => 'Ada Lovelace'])->assertForbidden();
    }

    public function test_should_forbid_creating_and_deleting_customers_when_support(): void
    {
        $this->actingAsRole(Role::Support);
        $customer = Customer::factory()->create();

        $this->postJson('/api/customers', ['name' => 'Ada', 'email' => 'ada@lovelace.test'])->assertForbidden();
        $this->deleteJson("/api/customers/{$customer->id}")->assertForbidden();
    }

    public function test_should_allow_reading_orders_but_not_refunding_when_support(): void
    {
        $this->actingAsRole(Role::Support);
        $order = Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 10000]);

        $this->getJson('/api/orders')->assertOk();
        $this->getJson("/api/orders/{$order->id}")->assertOk();
        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 10, 'reason' => 'Damaged box'])->assertForbidden();
    }

    public function test_should_allow_deleting_bulk_archiving_and_refunding_when_manager(): void
    {
        $this->actingAsRole(Role::Manager);
        $product = Product::factory()->create();
        $other = Product::factory()->create();
        $order = Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 10000]);

        $this->postJson('/api/products/bulk-archive', ['ids' => [$other->id]])->assertOk()->assertJsonPath('archived', 1);
        $this->deleteJson("/api/products/{$product->id}")->assertNoContent();
        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 10, 'reason' => 'Damaged box'])->assertOk();
    }

    public function test_should_forbid_listing_users_when_not_admin(): void
    {
        foreach ([Role::Manager, Role::Support] as $role) {
            $this->actingAsRole($role);

            $this->getJson('/api/users')->assertForbidden();
        }
    }

    public function test_should_list_users_without_secrets_when_admin(): void
    {
        $admin = $this->actingAsAdmin();

        $this->getJson('/api/users')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.id', $admin->id)
            ->assertJsonPath('data.0.role', 'admin')
            ->assertJsonMissingPath('data.0.password');
    }
}
