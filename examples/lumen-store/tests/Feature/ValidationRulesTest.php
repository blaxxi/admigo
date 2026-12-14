<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\ProductStatus;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class ValidationRulesTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    private const OWN_EMAIL = 'ada@lovelace.test';

    private const OTHER_EMAIL = 'grace@hopper.test';

    private const ORDER_TOTAL_CENTS = 10000;

    private const REFUNDED_CENTS = 2450;

    private const REFUNDABLE_AMOUNT = 75.5;

    private const ORDERED_STATUSES = ['active', 'archived'];

    private const ALL_STATUSES = ['draft', 'active', 'archived'];

    private const DRAFT_LOCKED = 'Products with orders cannot return to draft.';

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsAdmin();
    }

    public function test_should_reject_taken_email_and_accept_own_when_checking_email(): void
    {
        $customer = Customer::factory()->create(['email' => self::OWN_EMAIL]);
        Customer::factory()->create(['email' => self::OTHER_EMAIL]);

        $this->postJson('/api/customers/email-check', ['email' => self::OWN_EMAIL, 'except' => $customer->id])
            ->assertNoContent();
        $this->postJson('/api/customers/email-check', ['email' => 'new@lumen.test'])
            ->assertNoContent();
        $this->postJson('/api/customers/email-check', ['email' => self::OTHER_EMAIL, 'except' => $customer->id])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['email']);
        $this->postJson('/api/customers/email-check', ['email' => self::OWN_EMAIL])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['email']);
    }

    public function test_should_reject_malformed_input_when_checking_email(): void
    {
        $this->postJson('/api/customers/email-check', ['email' => 'not-an-email', 'except' => 'abc'])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['email', 'except']);
        $this->postJson('/api/customers/email-check', [])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['email']);
    }

    public function test_should_cap_refund_amount_at_refundable_balance_when_loading_refund_rules(): void
    {
        $order = Order::factory()->create([
            'status' => OrderStatus::Paid,
            'total_cents' => self::ORDER_TOTAL_CENTS,
            'refunded_cents' => self::REFUNDED_CENTS,
        ]);

        $this->getJson("/api/orders/{$order->id}/refund-rules")
            ->assertOk()
            ->assertExactJson(['data' => [
                'type' => 'object',
                'required' => ['amount', 'reason'],
                'properties' => [
                    'amount' => ['type' => 'number', 'exclusiveMinimum' => 0, 'maximum' => self::REFUNDABLE_AMOUNT],
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ]]);
    }

    public function test_should_cap_refund_amount_at_zero_when_order_is_not_refundable(): void
    {
        $order = Order::factory()->create(['status' => OrderStatus::Pending, 'total_cents' => self::ORDER_TOTAL_CENTS]);

        $this->getJson("/api/orders/{$order->id}/refund-rules")
            ->assertOk()
            ->assertJsonPath('data.properties.amount.maximum', 0);
    }

    public function test_should_reject_draft_when_product_with_orders_is_updated(): void
    {
        $product = $this->orderedProduct();

        $this->putJson("/api/products/{$product->id}", ['status' => 'draft'])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['status']);
        $this->putJson("/api/products/{$product->id}", ['status' => 'archived'])
            ->assertOk();
        $this->putJson('/api/products/'.Product::factory()->create()->id, ['status' => 'draft'])
            ->assertOk();

        $this->assertSame(ProductStatus::Archived, $product->fresh()->status);
    }

    public function test_should_give_one_status_message_when_request_and_bulk_return_ordered_product_to_draft(): void
    {
        $product = $this->orderedProduct();

        $this->putJson("/api/products/{$product->id}", ['status' => 'draft'])
            ->assertUnprocessable()
            ->assertExactJson(['message' => self::DRAFT_LOCKED, 'errors' => ['status' => [self::DRAFT_LOCKED]]]);
        $this->postJson('/api/products/bulk-update', ['selection' => ['ids' => [$product->id]], 'data' => ['status' => 'draft']])
            ->assertOk()
            ->assertJsonPath('failed.0.message', self::DRAFT_LOCKED);
    }

    public function test_should_keep_enum_message_when_ordered_product_gets_unknown_status(): void
    {
        $product = $this->orderedProduct();

        $this->putJson("/api/products/{$product->id}", ['status' => 'unknown'])
            ->assertUnprocessable()
            ->assertExactJson(['message' => 'The selected status is invalid.', 'errors' => ['status' => ['The selected status is invalid.']]]);
    }

    public function test_should_keep_draft_and_save_edits_when_ordered_product_is_already_draft(): void
    {
        $product = $this->orderedProduct(ProductStatus::Draft);

        $this->putJson("/api/products/{$product->id}", ['status' => 'draft', 'name' => ['en' => 'Renamed draft']])
            ->assertOk()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.name.en', 'Renamed draft');
        $this->postJson('/api/products/bulk-update', ['selection' => ['ids' => [$product->id]], 'data' => ['status' => 'draft']])
            ->assertOk()
            ->assertJsonPath('succeeded', [$product->id]);
    }

    public function test_should_allow_every_status_in_rules_when_ordered_product_is_draft(): void
    {
        $product = $this->orderedProduct(ProductStatus::Draft);

        $this->getJson("/api/products/{$product->id}")
            ->assertOk()
            ->assertJsonPath('data.meta.rules.status.enumValues', self::ALL_STATUSES);
    }

    public function test_should_fail_row_when_bulk_update_returns_product_with_orders_to_draft(): void
    {
        $product = $this->orderedProduct();

        $this->postJson('/api/products/bulk-update', ['selection' => ['ids' => [$product->id]], 'data' => ['status' => 'draft']])
            ->assertOk()
            ->assertJsonPath('succeeded', [])
            ->assertJsonPath('failed.0.id', $product->id)
            ->assertJsonPath('failed.0.status', 422);

        $this->assertSame(ProductStatus::Active, $product->fresh()->status);
    }

    public function test_should_expose_status_rules_only_when_product_has_orders(): void
    {
        $ordered = $this->orderedProduct();
        $unordered = Product::factory()->create();

        $this->getJson("/api/products/{$ordered->id}")
            ->assertOk()
            ->assertJsonPath('data.meta', ['rules' => ['status' => ['enumValues' => self::ORDERED_STATUSES]]]);
        $this->getJson("/api/products/{$unordered->id}")
            ->assertOk()
            ->assertJsonMissingPath('data.meta');
        $this->getJson('/api/products?sort=id')
            ->assertOk()
            ->assertJsonPath('data.0.meta.rules.status.enumValues', self::ORDERED_STATUSES)
            ->assertJsonMissingPath('data.1.meta');
    }

    private function orderedProduct(ProductStatus $status = ProductStatus::Active): Product
    {
        $product = Product::factory()->create(['status' => $status, 'price_cents' => 500]);
        Order::factory()->hasAttached($product, ['quantity' => 1, 'unit_price_cents' => 500])->create();

        return $product;
    }
}
