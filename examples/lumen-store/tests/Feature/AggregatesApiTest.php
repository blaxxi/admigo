<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\ProductStatus;
use App\Enums\Role;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class AggregatesApiTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsAdmin();
    }

    public function test_should_count_orders_by_status(): void
    {
        Order::factory()->count(2)->create(['status' => OrderStatus::Paid]);
        Order::factory()->create(['status' => OrderStatus::Pending]);

        $this->getJson('/api/orders/aggregate?metric=count&groupBy=status')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => 'paid', 'value' => 2],
                ['key' => 'pending', 'value' => 1],
            ]]);
    }

    public function test_should_count_all_orders_when_ungrouped(): void
    {
        Order::factory()->count(3)->create();

        $this->getJson('/api/orders/aggregate?metric=count')
            ->assertOk()
            ->assertExactJson(['data' => [['key' => null, 'value' => 3]]]);
    }

    public function test_should_answer_zero_when_no_order_matches_an_ungrouped_metric(): void
    {
        $this->getJson('/api/orders/aggregate?metric=sum:total')
            ->assertOk()
            ->assertExactJson(['data' => [['key' => null, 'value' => 0]]]);
    }

    public function test_should_sum_order_totals_in_decimal_money_per_day(): void
    {
        $this->order('2026-10-30', 1050);
        $this->order('2026-10-30', 2025);
        $this->order('2026-11-02', 99);

        $this->getJson('/api/orders/aggregate?metric=sum:total&groupBy=placed_on:day')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => '2026-10-30', 'value' => 30.75],
                ['key' => '2026-11-02', 'value' => 0.99],
            ]]);
    }

    public function test_should_fold_days_into_weeks_starting_on_monday(): void
    {
        $this->order('2026-11-01', 100);
        $this->order('2026-11-02', 200);
        $this->order('2026-11-08', 300);

        $this->getJson('/api/orders/aggregate?metric=count&groupBy=placed_on:week')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => '2026-10-26', 'value' => 1],
                ['key' => '2026-11-02', 'value' => 2],
            ]]);
    }

    public function test_should_fold_days_into_months(): void
    {
        $this->order('2026-10-30', 100);
        $this->order('2026-11-02', 200);
        $this->order('2026-11-28', 300);

        $this->getJson('/api/orders/aggregate?metric=sum:total&groupBy=placed_on:month')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => '2026-10-01', 'value' => 1],
                ['key' => '2026-11-01', 'value' => 5],
            ]]);
    }

    public function test_should_sum_refunds_within_list_filters(): void
    {
        Order::factory()->create(['status' => OrderStatus::Refunded, 'total_cents' => 500, 'refunded_cents' => 500]);
        Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 900, 'refunded_cents' => 150]);

        $this->getJson('/api/orders/aggregate?metric=sum:refunded&filter[status]=paid')
            ->assertOk()
            ->assertExactJson(['data' => [['key' => null, 'value' => 1.5]]]);
    }

    public function test_should_sum_order_totals_per_customer(): void
    {
        $first = Order::factory()->create(['total_cents' => 1000, 'refunded_cents' => 0]);
        Order::factory()->create(['customer_id' => $first->customer_id, 'total_cents' => 250, 'refunded_cents' => 0]);
        $other = Order::factory()->create(['total_cents' => 300, 'refunded_cents' => 0]);

        $this->getJson('/api/orders/aggregate?metric=sum:total&groupBy=customer_id')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => (string) $first->customer_id, 'value' => 12.5],
                ['key' => (string) $other->customer_id, 'value' => 3],
            ]]);
    }

    public function test_should_reject_unknown_metrics_and_groupings(): void
    {
        $this->getJson('/api/orders/aggregate?metric=avg:total&groupBy=payment')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['metric', 'groupBy']);
    }

    public function test_should_require_a_metric(): void
    {
        $this->getJson('/api/orders/aggregate')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['metric']);
    }

    public function test_should_reject_filters_the_list_does_not_allow(): void
    {
        $this->getJson('/api/orders/aggregate?metric=count&filter[total]=5')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter']);
    }

    public function test_should_count_products_by_status_and_by_category(): void
    {
        $lamps = Category::factory()->create();
        $desks = Category::factory()->create();
        Product::factory()->count(2)->create(['status' => ProductStatus::Active, 'category_id' => $lamps->id]);
        Product::factory()->create(['status' => ProductStatus::Draft, 'category_id' => $desks->id]);

        $this->getJson('/api/products/aggregate?metric=count&groupBy=status')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => 'active', 'value' => 2],
                ['key' => 'draft', 'value' => 1],
            ]]);
        $this->getJson('/api/products/aggregate?metric=count&groupBy=category_id')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => (string) $lamps->id, 'value' => 2],
                ['key' => (string) $desks->id, 'value' => 1],
            ]]);
    }

    public function test_should_sum_product_revenue_and_units_from_live_orders_per_category(): void
    {
        $lamps = Category::factory()->create();
        $desks = Category::factory()->create();
        $lamp = Product::factory()->create(['category_id' => $lamps->id]);
        $shade = Product::factory()->create(['category_id' => $lamps->id]);
        $desk = Product::factory()->create(['category_id' => $desks->id]);
        $this->sell($lamp, OrderStatus::Paid, 2, 1050);
        $this->sell($shade, OrderStatus::Shipped, 1, 499);
        $this->sell($desk, OrderStatus::Pending, 3, 2000);
        $this->sell($desk, OrderStatus::Cancelled, 4, 2000);
        $this->sell($lamp, OrderStatus::Refunded, 5, 1050);

        $this->getJson('/api/products/aggregate?metric=sum:revenue&groupBy=category_id')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => (string) $lamps->id, 'value' => 25.99],
                ['key' => (string) $desks->id, 'value' => 60],
            ]]);
        $this->getJson("/api/products/aggregate?metric=sum:units_sold&filter[category_id]={$lamps->id}")
            ->assertOk()
            ->assertExactJson(['data' => [['key' => null, 'value' => 3]]]);
    }

    public function test_should_apply_every_order_list_filter_to_order_aggregates(): void
    {
        $customer = Customer::factory()->create();
        $match = $this->customerOrder($customer, OrderStatus::Paid, '2026-11-02', 1200, 300);
        $sameDay = $this->customerOrder($customer, OrderStatus::Paid, '2026-11-02', 800, 100);
        $this->customerOrder($customer, OrderStatus::Paid, '2026-11-02', 500, 0);
        $this->customerOrder($customer, OrderStatus::Shipped, '2026-11-02', 700, 200);
        $this->customerOrder($customer, OrderStatus::Paid, '2026-11-03', 900, 200);
        $this->customerOrder(Customer::factory()->create(), OrderStatus::Paid, '2026-11-02', 600, 200);
        $filters = http_build_query(['filter' => [
            'id' => implode(',', [$match->id, $sameDay->id, $match->id + 100]),
            'status' => 'paid',
            'customer_id' => $customer->id,
            'placed_on' => '2026-11-02',
            'refunded' => ['gt' => 0.5],
        ]]);

        $this->getJson("/api/orders/aggregate?metric=count&groupBy=status&{$filters}")
            ->assertOk()
            ->assertExactJson(['data' => [['key' => 'paid', 'value' => 2]]]);
        $this->getJson("/api/orders/aggregate?metric=sum:total&groupBy=placed_on:day&{$filters}")
            ->assertOk()
            ->assertExactJson(['data' => [['key' => '2026-11-02', 'value' => 20]]]);
    }

    public function test_should_count_new_customers_per_week(): void
    {
        Customer::factory()->create(['created_at' => '2026-11-02 09:00:00']);
        Customer::factory()->create(['created_at' => '2026-11-08 23:00:00']);
        Customer::factory()->create(['created_at' => '2026-11-09 08:00:00']);

        $this->getJson('/api/customers/aggregate?metric=count&groupBy=created_at:week')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['key' => '2026-11-02', 'value' => 2],
                ['key' => '2026-11-09', 'value' => 1],
            ]]);
    }

    public function test_should_answer_support_staff_who_may_view_both_lists(): void
    {
        $this->actingAsRole(Role::Support);

        $this->getJson('/api/products/aggregate?metric=count')->assertOk();
        $this->getJson('/api/orders/aggregate?metric=count')->assertOk();
    }

    public function test_should_require_a_session(): void
    {
        $this->app['auth']->forgetGuards();

        $this->getJson('/api/orders/aggregate?metric=count')->assertUnauthorized();
    }

    private function sell(Product $product, OrderStatus $status, int $quantity, int $unitPriceCents): void
    {
        Order::factory()
            ->hasAttached($product, ['quantity' => $quantity, 'unit_price_cents' => $unitPriceCents])
            ->create(['status' => $status, 'total_cents' => $quantity * $unitPriceCents]);
    }

    private function customerOrder(Customer $customer, OrderStatus $status, string $placedOn, int $totalCents, int $refundedCents): Order
    {
        return Order::factory()->for($customer)->create([
            'status' => $status,
            'placed_on' => $placedOn,
            'total_cents' => $totalCents,
            'refunded_cents' => $refundedCents,
        ]);
    }

    private function order(string $placedOn, int $totalCents): void
    {
        Order::factory()->create(['placed_on' => $placedOn, 'total_cents' => $totalCents, 'refunded_cents' => 0]);
    }
}
