<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\ProductStatus;
use App\Exceptions\AttributeRuleViolation;
use App\Exceptions\ResourceInUse;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\ActsAsStaff;
use Tests\Support\MoneyLimits;
use Tests\TestCase;

final class ProductsApiTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    private const MAX_PER_PAGE = 100;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsAdmin();
    }

    public function test_should_paginate_products_when_listing(): void
    {
        Product::factory()->count(20)->create();

        $this->getJson('/api/products?per_page=5&page=2')
            ->assertOk()
            ->assertJsonCount(5, 'data')
            ->assertJsonPath('meta.total', 20)
            ->assertJsonPath('meta.per_page', 5)
            ->assertJsonPath('meta.current_page', 2)
            ->assertJsonPath('meta.last_page', 4);
    }

    public function test_should_cap_page_size_when_per_page_exceeds_maximum(): void
    {
        Product::factory()->count(3)->create();

        $this->getJson('/api/products?per_page=500')
            ->assertOk()
            ->assertJsonPath('meta.per_page', self::MAX_PER_PAGE);
    }

    public function test_should_return_only_matching_status_when_filtering_by_status(): void
    {
        Product::factory()->count(2)->create(['status' => ProductStatus::Active]);
        Product::factory()->create(['status' => ProductStatus::Draft]);

        $this->getJson('/api/products?filter[status]=active')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.status', 'active');
    }

    public function test_should_return_only_category_products_when_filtering_by_category(): void
    {
        $category = Category::factory()->create();
        $product = Product::factory()->for($category)->create();
        Product::factory()->create();

        $this->getJson("/api/products?filter[category_id]={$category->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $product->id);
    }

    public function test_should_return_products_of_every_listed_category_when_filtering_by_several(): void
    {
        $first = Category::factory()->create();
        $second = Category::factory()->create();
        Product::factory()->for($first)->create();
        Product::factory()->for($second)->create();
        Product::factory()->create();

        $this->getJson("/api/products?filter[category_id]={$first->id},{$second->id}")
            ->assertOk()
            ->assertJsonCount(2, 'data');
    }

    public function test_should_match_reserved_and_unicode_characters_when_searching(): void
    {
        $match = Product::factory()->create(['name' => ['en' => 'Café & Co']]);
        Product::factory()->create(['name' => ['en' => 'Cafe and friends']]);

        $query = http_build_query(['filter' => ['search' => 'café & co']]);

        $this->getJson("/api/products?{$query}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $match->id);
    }

    public function test_should_return_exactly_requested_rows_when_filtering_by_ids(): void
    {
        $products = Product::factory()->count(5)->create();
        $ids = [$products[0]->id, $products[2]->id, $products[4]->id];

        $this->getJson('/api/products?filter[id]='.implode(',', $ids))
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.*.id', $ids);
    }

    public function test_should_order_by_price_descending_when_sorting_by_negative_price(): void
    {
        Product::factory()->create(['price_cents' => 1000]);
        Product::factory()->create(['price_cents' => 3000]);
        Product::factory()->create(['price_cents' => 2000]);

        $this->getJson('/api/products?sort=-price')
            ->assertOk()
            ->assertJsonPath('data.*.price', [30, 20, 10]);
    }

    public function test_should_count_sales_from_live_orders_only_when_listing_and_showing(): void
    {
        $sold = Product::factory()->create();
        $unsold = Product::factory()->create();
        $this->sell($sold, OrderStatus::Pending, 1, 500);
        $this->sell($sold, OrderStatus::Paid, 2, 500);
        $this->sell($sold, OrderStatus::Shipped, 1, 700);
        $this->sell($sold, OrderStatus::Cancelled, 5, 500);
        $this->sell($sold, OrderStatus::Refunded, 3, 500);

        $this->getJson("/api/products?filter[id]={$sold->id},{$unsold->id}")
            ->assertOk()
            ->assertJsonPath('data.*.units_sold', [4, 0])
            ->assertJsonPath('data.*.revenue', [22, 0]);
        $this->getJson("/api/products/{$sold->id}")
            ->assertOk()
            ->assertJsonPath('data.units_sold', 4)
            ->assertJsonPath('data.revenue', 22);
    }

    public function test_should_rank_products_by_revenue_and_by_units_sold(): void
    {
        $bestseller = Product::factory()->create();
        $premium = Product::factory()->create();
        $unsold = Product::factory()->create();
        $this->sell($bestseller, OrderStatus::Paid, 6, 100);
        $this->sell($premium, OrderStatus::Shipped, 1, 2500);

        $this->getJson('/api/products?sort=-revenue')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$premium->id, $bestseller->id, $unsold->id]);
        $this->getJson('/api/products?sort=-units_sold')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$bestseller->id, $premium->id, $unsold->id]);
        $this->getJson('/api/products?sort=units_sold')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$unsold->id, $premium->id, $bestseller->id]);
    }

    public function test_should_expose_money_as_decimal_and_image_url_as_null_when_showing(): void
    {
        $product = Product::factory()->create(['price_cents' => 1999, 'image_path' => null]);

        $this->getJson("/api/products/{$product->id}")
            ->assertOk()
            ->assertJsonPath('data.price', 19.99)
            ->assertJsonPath('data.image_url', null)
            ->assertJsonPath('data.category.id', $product->category_id);
    }

    public function test_should_store_product_and_convert_price_to_cents_when_payload_is_valid(): void
    {
        $category = Category::factory()->create();

        $this->postJson('/api/products', [
            'name' => ['en' => 'Desk lamp'],
            'description' => ['en' => 'Adjustable desk light.'],
            'price' => 49.9,
            'status' => 'active',
            'category_id' => $category->id,
        ])
            ->assertCreated()
            ->assertJsonPath('data.name.en', 'Desk lamp')
            ->assertJsonPath('data.price', 49.9);

        $this->assertDatabaseHas('products', ['name->en' => 'Desk lamp', 'price_cents' => 4990]);
    }

    public function test_should_return_field_errors_when_store_payload_is_invalid(): void
    {
        $this->postJson('/api/products', [
            'name' => str_repeat('a', 121),
            'price' => -1,
            'status' => 'sold',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name', 'price', 'status', 'category_id']);
    }

    public function test_should_store_product_when_price_is_the_maximum(): void
    {
        $this->postJson('/api/products', $this->productPayload(['price' => MoneyLimits::MAX_AMOUNT]))
            ->assertCreated()
            ->assertJsonPath('data.price', MoneyLimits::MAX_AMOUNT);
    }

    public function test_should_reject_price_when_it_exceeds_the_maximum(): void
    {
        $this->postJson('/api/products', $this->productPayload(['price' => MoneyLimits::OVER_MAX_AMOUNT]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['price']);
    }

    public function test_should_require_name_when_storing(): void
    {
        $this->postJson('/api/products', ['price' => 10])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name']);
    }

    public function test_should_return_absolute_image_url_when_storing_with_image(): void
    {
        Storage::fake('public');
        $category = Category::factory()->create();

        $response = $this->post('/api/products', [
            'name' => ['en' => 'Pendant light'],
            'description' => ['en' => 'A warm pendant light.'],
            'price' => '120.00',
            'status' => 'draft',
            'category_id' => $category->id,
            'image' => UploadedFile::fake()->image('pendant.jpg'),
        ], ['Accept' => 'application/json'])->assertCreated();

        $product = Product::query()->findOrFail($response->json('data.id'));

        Storage::disk('public')->assertExists($product->image_path);
        $this->assertStringStartsWith('http', $response->json('data.image_url'));
        $this->assertStringEndsWith($product->image_path, $response->json('data.image_url'));
    }

    public function test_should_replace_image_when_updating_with_spoofed_put(): void
    {
        Storage::fake('public');
        $oldPath = UploadedFile::fake()->image('old.jpg')->store('products', 'public');
        $product = Product::factory()->create(['image_path' => $oldPath]);

        $response = $this->post("/api/products/{$product->id}", [
            '_method' => 'PUT',
            'image' => UploadedFile::fake()->image('new.jpg'),
        ], ['Accept' => 'application/json'])->assertOk();

        $newPath = $product->fresh()->image_path;

        $this->assertNotSame($oldPath, $newPath);
        Storage::disk('public')->assertMissing($oldPath);
        Storage::disk('public')->assertExists($newPath);
        $this->assertStringEndsWith($newPath, $response->json('data.image_url'));
    }

    public function test_should_keep_previous_image_when_update_is_rejected(): void
    {
        Storage::fake('public');
        $oldPath = UploadedFile::fake()->image('old.jpg')->store('products', 'public');
        $product = Product::factory()->create(['price_cents' => 0, 'status' => ProductStatus::Draft, 'image_path' => $oldPath]);

        $this->post("/api/products/{$product->id}", [
            '_method' => 'PUT',
            'status' => 'active',
            'image' => UploadedFile::fake()->image('new.jpg'),
        ], ['Accept' => 'application/json'])->assertUnprocessable();

        $this->assertSame($oldPath, $product->fresh()->image_path);
        $this->assertSame([$oldPath], Storage::disk('public')->files('products'));
    }

    public function test_should_update_only_given_fields_when_updating(): void
    {
        $product = Product::factory()->create(['name' => ['en' => 'Old'], 'price_cents' => 500]);

        $this->putJson("/api/products/{$product->id}", ['price' => 12.34])
            ->assertOk()
            ->assertJsonPath('data.name.en', 'Old')
            ->assertJsonPath('data.price', 12.34);
    }

    public function test_should_rate_a_product_and_filter_by_rating_when_updating(): void
    {
        $product = Product::factory()->create();
        Product::factory()->create(['rating' => 2]);

        $this->putJson("/api/products/{$product->id}", ['rating' => 4])
            ->assertOk()
            ->assertJsonPath('data.rating', 4);

        $this->getJson('/api/products?filter[rating]=4')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $product->id);
    }

    public function test_should_reject_a_rating_outside_one_to_five_and_allow_clearing_it(): void
    {
        $product = Product::factory()->create(['rating' => 3]);

        $this->putJson("/api/products/{$product->id}", ['rating' => 6])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['rating']);

        $this->putJson("/api/products/{$product->id}", ['rating' => null])
            ->assertOk()
            ->assertJsonPath('data.rating', null);
    }

    public function test_should_reject_activation_when_product_is_free(): void
    {
        $product = Product::factory()->create(['price_cents' => 0, 'status' => ProductStatus::Draft]);
        Exceptions::fake();

        $this->putJson("/api/products/{$product->id}", ['status' => 'active'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['status' => 'Free products cannot be active.'])
            ->assertJsonMissingValidationErrors(['price']);

        Exceptions::assertNotReported(AttributeRuleViolation::class);
    }

    public function test_should_key_error_on_price_when_price_change_makes_active_product_free(): void
    {
        $product = Product::factory()->create(['price_cents' => 900, 'status' => ProductStatus::Active]);

        $this->putJson("/api/products/{$product->id}", ['price' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['price' => 'Free products cannot be active.'])
            ->assertJsonMissingValidationErrors(['status']);

        $this->assertSame(900, $product->fresh()->price_cents);
    }

    public function test_should_treat_like_wildcards_literally_when_searching(): void
    {
        $percent = Product::factory()->create(['name' => ['en' => 'Lamp 50% off']]);
        $underscore = Product::factory()->create(['name' => ['en' => 'Lamp a_b']]);
        Product::factory()->create(['name' => ['en' => 'Lamp 500 off']]);
        Product::factory()->create(['name' => ['en' => 'Lamp axb']]);

        $this->getJson('/api/products?'.http_build_query(['filter' => ['search' => '50%']]))
            ->assertOk()
            ->assertJsonPath('data.*.id', [$percent->id]);

        $this->getJson('/api/products?'.http_build_query(['filter' => ['search' => 'a_b']]))
            ->assertOk()
            ->assertJsonPath('data.*.id', [$underscore->id]);
    }

    public function test_should_reject_unknown_sort_field(): void
    {
        $this->getJson('/api/products?sort=price_cents')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['sort']);
    }

    public function test_should_delete_product_and_its_image_when_destroying(): void
    {
        Storage::fake('public');
        $path = UploadedFile::fake()->image('a.jpg')->store('products', 'public');
        $product = Product::factory()->create(['image_path' => $path]);

        $this->deleteJson("/api/products/{$product->id}")->assertNoContent();

        $this->assertModelMissing($product);
        Storage::disk('public')->assertMissing($path);
    }

    public function test_should_conflict_when_destroying_product_with_orders(): void
    {
        $product = Product::factory()->create();
        Order::factory()->hasAttached($product, ['quantity' => 1, 'unit_price_cents' => 100])->create();

        Exceptions::fake();

        $this->deleteJson("/api/products/{$product->id}")
            ->assertConflict()
            ->assertJsonPath('message', 'Product has orders and cannot be deleted.');

        Exceptions::assertNotReported(ResourceInUse::class);

        $this->assertModelExists($product);
    }

    public function test_should_archive_given_products_when_bulk_archiving(): void
    {
        $products = Product::factory()->count(3)->create(['status' => ProductStatus::Active]);

        $this->postJson('/api/products/bulk-archive', ['ids' => $products->take(2)->modelKeys()])
            ->assertOk()
            ->assertExactJson(['archived' => 2]);

        $this->assertSame(ProductStatus::Archived, $products[0]->fresh()->status);
        $this->assertSame(ProductStatus::Active, $products[2]->fresh()->status);
    }

    private function sell(Product $product, OrderStatus $status, int $quantity, int $unitPriceCents): void
    {
        Order::factory()
            ->hasAttached($product, ['quantity' => $quantity, 'unit_price_cents' => $unitPriceCents])
            ->create(['status' => $status, 'total_cents' => $quantity * $unitPriceCents]);
    }

    private function productPayload(array $overrides): array
    {
        return [
            'name' => ['en' => 'Bounded lamp'],
            'description' => ['en' => 'Adjustable desk light.'],
            'price' => 10,
            'status' => 'draft',
            'category_id' => Category::factory()->create()->id,
            ...$overrides,
        ];
    }
}
