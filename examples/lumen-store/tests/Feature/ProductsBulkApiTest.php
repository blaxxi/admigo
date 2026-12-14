<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\ProductStatus;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\ActsAsStaff;
use Tests\Support\MoneyLimits;
use Tests\Support\TransactionLevelRecordingDisk;
use Tests\TestCase;

final class ProductsBulkApiTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    private const MISSING_ID = 999999;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsAdmin();
    }

    public function test_should_update_selected_ids_when_bulk_updating(): void
    {
        $products = Product::factory()->count(3)->create(['status' => ProductStatus::Draft]);
        $ids = $products->take(2)->modelKeys();

        $this->postJson('/api/products/bulk-update', [
            'selection' => ['ids' => $ids],
            'data' => ['status' => 'archived', 'price' => 15.5],
        ])
            ->assertOk()
            ->assertExactJson(['succeeded' => $ids, 'failed' => []]);

        $this->assertDatabaseHas('products', ['id' => $ids[0], 'status' => 'archived', 'price_cents' => 1550]);
        $this->assertSame(ProductStatus::Draft, $products[2]->fresh()->status);
    }

    public function test_should_update_all_matching_rows_except_excluded_when_selecting_by_filter(): void
    {
        $category = Category::factory()->create();
        $inCategory = Product::factory()->count(3)->for($category)->create(['status' => ProductStatus::Draft]);
        $outside = Product::factory()->create(['status' => ProductStatus::Draft]);
        $excluded = $inCategory[1]->id;

        $this->postJson('/api/products/bulk-update', [
            'selection' => ['filter' => ['category_id' => $category->id], 'except' => [$excluded]],
            'data' => ['status' => 'archived'],
        ])
            ->assertOk()
            ->assertExactJson(['succeeded' => [$inCategory[0]->id, $inCategory[2]->id], 'failed' => []]);

        $this->assertSame(ProductStatus::Draft, $inCategory[1]->fresh()->status);
        $this->assertSame(ProductStatus::Draft, $outside->fresh()->status);
    }

    public function test_should_report_row_failures_without_aborting_others_when_bulk_updating(): void
    {
        $free = Product::factory()->create(['price_cents' => 0, 'status' => ProductStatus::Draft]);
        $paid = Product::factory()->create(['price_cents' => 900, 'status' => ProductStatus::Draft]);

        $this->postJson('/api/products/bulk-update', [
            'selection' => ['ids' => [$free->id, $paid->id, self::MISSING_ID]],
            'data' => ['status' => 'active'],
        ])
            ->assertOk()
            ->assertExactJson([
                'succeeded' => [$paid->id],
                'failed' => [
                    ['id' => $free->id, 'message' => 'Free products cannot be active.', 'status' => 422],
                    ['id' => self::MISSING_ID, 'message' => 'Product not found.', 'status' => 404],
                ],
            ]);

        $this->assertSame(ProductStatus::Draft, $free->fresh()->status);
        $this->assertSame(ProductStatus::Active, $paid->fresh()->status);
    }

    public function test_should_reject_request_when_selection_is_missing_both_ids_and_filter(): void
    {
        $this->postJson('/api/products/bulk-update', ['selection' => ['except' => [1]], 'data' => ['status' => 'draft']])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['selection']);
    }

    public function test_should_reject_request_when_selection_has_both_ids_and_filter(): void
    {
        $this->postJson('/api/products/bulk-delete', ['selection' => ['ids' => [1], 'filter' => ['status' => 'draft']]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['selection']);
    }

    public function test_should_reject_request_when_bulk_data_is_invalid(): void
    {
        $product = Product::factory()->create();

        $this->postJson('/api/products/bulk-update', [
            'selection' => ['ids' => [$product->id]],
            'data' => ['price' => -5],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['data.price']);
    }

    public function test_should_reject_request_without_writing_when_bulk_price_exceeds_the_maximum(): void
    {
        $products = Product::factory()->count(2)->create(['price_cents' => 500, 'status' => ProductStatus::Draft]);

        $this->postJson('/api/products/bulk-update', [
            'selection' => ['ids' => $products->modelKeys()],
            'data' => ['status' => 'archived', 'price' => MoneyLimits::OVER_MAX_AMOUNT],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['data.price']);

        $this->assertSame([500, 500], $products->map(fn (Product $product): int => $product->fresh()->price_cents)->all());
        $this->assertSame(0, Product::query()->where('status', ProductStatus::Archived)->count());
    }

    public function test_should_delete_rows_and_report_blocked_ones_when_bulk_deleting(): void
    {
        $ordered = Product::factory()->create();
        Order::factory()->hasAttached($ordered, ['quantity' => 2, 'unit_price_cents' => 500])->create();
        $free = Product::factory()->create();

        $this->postJson('/api/products/bulk-delete', ['selection' => ['ids' => [$ordered->id, $free->id]]])
            ->assertOk()
            ->assertExactJson([
                'succeeded' => [$free->id],
                'failed' => [['id' => $ordered->id, 'message' => 'Product has orders and cannot be deleted.', 'status' => 409]],
            ]);

        $this->assertModelExists($ordered);
        $this->assertModelMissing($free);
    }

    public function test_should_delete_images_only_after_row_deletion_commits_when_bulk_deleting(): void
    {
        $disk = TransactionLevelRecordingDisk::replacing(Storage::fake('public'));
        Storage::set('public', $disk);
        $path = UploadedFile::fake()->image('a.jpg')->store('products', 'public');
        $product = Product::factory()->create(['image_path' => $path]);
        $levelOutsideBulk = DB::transactionLevel();

        $this->postJson('/api/products/bulk-delete', ['selection' => ['ids' => [$product->id]]])->assertOk();

        $this->assertSame([$levelOutsideBulk], $disk->deleteLevels);
        $disk->assertMissing($path);
    }

    public function test_should_delete_matching_rows_when_bulk_deleting_by_filter(): void
    {
        $drafts = Product::factory()->count(2)->create(['status' => ProductStatus::Draft]);
        $active = Product::factory()->create(['status' => ProductStatus::Active]);

        $this->postJson('/api/products/bulk-delete', ['selection' => ['filter' => ['status' => 'draft']]])
            ->assertOk()
            ->assertExactJson(['succeeded' => $drafts->modelKeys(), 'failed' => []]);

        $this->assertModelExists($active);
    }

    public function test_should_select_every_row_when_filter_is_empty(): void
    {
        $products = Product::factory()->count(3)->create(['status' => ProductStatus::Draft]);

        $this->postJson('/api/products/bulk-update', [
            'selection' => ['filter' => (object) [], 'except' => [$products[0]->id]],
            'data' => ['status' => 'archived'],
        ])
            ->assertOk()
            ->assertExactJson(['succeeded' => [$products[1]->id, $products[2]->id], 'failed' => []]);
    }
}
