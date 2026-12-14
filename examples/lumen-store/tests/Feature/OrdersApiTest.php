<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Exceptions\AttributeRuleViolation;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsAsStaff;
use Tests\Support\MoneyLimits;
use Tests\TestCase;

final class OrdersApiTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsAdmin();
    }

    public function test_should_list_orders_with_decimal_money_and_payment(): void
    {
        Order::factory()->create([
            'total_cents' => 12345,
            'refunded_cents' => 45,
            'placed_on' => '2026-03-14',
            'payment' => ['method' => 'card', 'brand' => 'visa', 'last4' => '4242'],
        ]);

        $this->getJson('/api/orders')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.total', 123.45)
            ->assertJsonPath('data.0.refunded', 0.45)
            ->assertJsonPath('data.0.placed_on', '2026-03-14')
            ->assertJsonPath('data.0.payment', ['method' => 'card', 'brand' => 'visa', 'last4' => '4242']);
    }

    public function test_should_return_only_matching_orders_when_filtering_by_status(): void
    {
        Order::factory()->create(['status' => OrderStatus::Shipped]);
        Order::factory()->create(['status' => OrderStatus::Pending]);

        $this->getJson('/api/orders?filter[status]=shipped')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.status', 'shipped');
    }

    public function test_should_return_only_orders_of_that_day_when_filtering_by_placed_on(): void
    {
        $match = Order::factory()->create(['placed_on' => '2026-11-02']);
        Order::factory()->create(['placed_on' => '2026-11-03']);

        $this->getJson('/api/orders?filter[placed_on]=2026-11-02')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$match->id]);
    }

    public function test_should_return_only_refunded_orders_when_filtering_refunded_above_amount(): void
    {
        Order::factory()->create(['total_cents' => 5000, 'refunded_cents' => 0]);
        $partial = Order::factory()->create(['total_cents' => 5000, 'refunded_cents' => 1250]);
        $small = Order::factory()->create(['total_cents' => 5000, 'refunded_cents' => 50]);

        $this->getJson('/api/orders?filter[refunded][gt]=0&sort=id')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$partial->id, $small->id]);
        $this->getJson('/api/orders?filter[refunded][gt]=0.5')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$partial->id]);
    }

    public function test_should_sort_orders_by_refunded_amount(): void
    {
        $least = Order::factory()->create(['total_cents' => 5000, 'refunded_cents' => 10]);
        $most = Order::factory()->create(['total_cents' => 5000, 'refunded_cents' => 4000]);
        $middle = Order::factory()->create(['total_cents' => 5000, 'refunded_cents' => 900]);

        $this->getJson('/api/orders?sort=-refunded')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$most->id, $middle->id, $least->id]);
    }

    public function test_should_reject_refunded_filter_when_operator_or_amount_is_invalid(): void
    {
        foreach (['filter[refunded][lt]=1', 'filter[refunded][gt]=-1', 'filter[refunded][gt]=abc', 'filter[refunded]=1'] as $query) {
            $this->getJson("/api/orders?{$query}")->assertUnprocessable();
        }
    }

    public function test_should_show_order_with_customer_and_null_payment(): void
    {
        $order = Order::factory()->create(['payment' => null]);

        $this->getJson("/api/orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('data.customer.id', $order->customer_id)
            ->assertJsonPath('data.payment', null);
    }

    public function test_should_show_order_lines_with_product_quantity_and_unit_price(): void
    {
        $product = Product::factory()->create();
        $order = Order::factory()->hasAttached($product, ['quantity' => 2, 'unit_price_cents' => 550])->create();

        $this->getJson("/api/orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('data.lines', [['product_id' => $product->id, 'quantity' => 2, 'unit_price' => 5.5]]);
    }

    public function test_should_add_partial_refund_when_amount_is_within_remaining(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 10000]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 25.5, 'reason' => 'Damaged box'])
            ->assertOk()
            ->assertJsonPath('data.refunded', 25.5)
            ->assertJsonPath('data.status', 'paid')
            ->assertJsonCount(1, 'data.refunds')
            ->assertJsonPath('data.refunds.0.amount', 25.5)
            ->assertJsonPath('data.refunds.0.reason', 'Damaged box');
    }

    public function test_should_keep_every_refund_reason_when_refunding_twice(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 10000, 'refunded_cents' => 0]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 10, 'reason' => 'Scratched lid'])->assertOk();

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 5, 'reason' => 'Late delivery'])
            ->assertOk()
            ->assertJsonPath('data.refunded', 15)
            ->assertJsonPath('data.refunds.*.reason', ['Scratched lid', 'Late delivery'])
            ->assertJsonPath('data.refunds.*.amount', [10, 5]);
    }

    public function test_should_check_balance_against_stored_row_when_instance_is_stale(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 10000, 'refunded_cents' => 0]);
        $stale = Order::query()->findOrFail($order->id);

        $order->refund(6000, 'First refund');

        $this->expectException(AttributeRuleViolation::class);

        try {
            $stale->refund(6000, 'Second refund');
        } finally {
            $this->assertSame(6000, $order->fresh()->refunded_cents);
            $this->assertSame(1, $order->refunds()->count());
        }
    }

    public function test_should_mark_order_refunded_when_refund_covers_remaining(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Shipped, 'total_cents' => 5000, 'refunded_cents' => 1000]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 40, 'reason' => 'Returned'])
            ->assertOk()
            ->assertJsonPath('data.refunded', 50)
            ->assertJsonPath('data.status', 'refunded');
    }

    public function test_should_reject_refund_when_amount_exceeds_remaining(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 5000, 'refunded_cents' => 4000]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 10.01, 'reason' => 'Too much'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['amount']);

        $this->assertSame(4000, $order->fresh()->refunded_cents);
    }

    public function test_should_reject_refund_when_amount_or_reason_is_invalid(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Paid]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 0, 'reason' => 'no'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['amount', 'reason']);
    }

    public function test_should_reject_refund_when_amount_exceeds_the_money_maximum(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Paid]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => MoneyLimits::OVER_MAX_AMOUNT, 'reason' => 'Overflow'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['amount' => 'greater than '.MoneyLimits::MAX_AMOUNT]);
    }

    public function test_should_reject_refund_when_order_is_not_paid(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Pending]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 1, 'reason' => 'Changed mind'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['amount']);
    }

    public function test_should_report_balance_and_reason_together_when_both_are_invalid(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Paid, 'total_cents' => 5000, 'refunded_cents' => 4000]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 10.01, 'reason' => 'no'])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['amount' => 'The amount may not exceed the refundable balance of 10.00.', 'reason']);
        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 10, 'reason' => 'no'])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['reason']);

        $this->assertSame(4000, $order->fresh()->refunded_cents);
    }

    public function test_should_report_unpaid_order_and_reason_together_when_both_are_invalid(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Pending]);

        $this->postJson("/api/orders/{$order->id}/refund", ['amount' => 1, 'reason' => 'no'])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['amount' => 'Only paid or shipped orders can be refunded.', 'reason']);
    }
}
