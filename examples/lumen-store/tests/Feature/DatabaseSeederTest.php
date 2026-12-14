<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\Role;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class DatabaseSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->destroyFakerGeneratorsOfPreviousTests();
    }

    public function test_should_seed_documented_sizes_when_seeding(): void
    {
        $this->seed();

        $this->assertSame(12, Category::query()->count());
        $this->assertSame(4, Category::query()->whereNull('parent_id')->count());
        $this->assertSame(240, Product::query()->count());
        $this->assertSame(80, Customer::query()->count());
        $this->assertSame(600, Order::query()->count());
        $this->assertSame(
            ['admin@lumen.test' => Role::Admin, 'manager@lumen.test' => Role::Manager, 'support@lumen.test' => Role::Support],
            User::query()->orderBy('email')->pluck('role', 'email')->all(),
        );
    }

    public function test_should_spread_customer_times_of_day_and_updates_when_seeding(): void
    {
        $this->seed();

        $customers = Customer::query()->get();
        $minutes = $customers->map(fn (Customer $customer): string => $customer->created_at->format('i'))->unique();
        $updates = $customers->map(fn (Customer $customer): string => $customer->updated_at->format('Y-m-d H:i'))->unique();

        $this->assertGreaterThan(30, $minutes->count());
        $this->assertGreaterThan(60, $updates->count());
        $customers->each(fn (Customer $customer) => $this->assertTrue($customer->updated_at->greaterThanOrEqualTo($customer->created_at)));
    }

    public function test_should_seed_product_with_reserved_and_unicode_characters_when_seeding(): void
    {
        $this->seed();

        $this->assertSame(1, Product::query()->where('name->en', 'Café & Co desk lamp, brass')->count());
    }

    public function test_should_produce_identical_data_when_seeding_twice(): void
    {
        DB::beginTransaction();
        $this->seed();
        $first = $this->fingerprint();
        DB::rollBack();

        $this->seed();

        $this->assertSame($first, $this->fingerprint());
    }

    public function test_should_keep_order_totals_consistent_with_items_when_seeding(): void
    {
        $this->seed();

        $order = Order::query()->with('products')->firstOrFail();
        $itemsTotal = $order->products->sum(fn (Product $product): int => $product->pivot->quantity * $product->pivot->unit_price_cents);

        $this->assertSame($order->total_cents, $itemsTotal);
    }

    public function test_should_keep_payments_and_refunds_consistent_with_status_when_seeding(): void
    {
        $this->seed();

        $orders = Order::query()->withSum('refunds', 'amount_cents')->get();
        $refunded = $orders->where('status', OrderStatus::Refunded);
        $settled = $orders->filter(fn (Order $order): bool => in_array($order->status, [OrderStatus::Paid, OrderStatus::Shipped, OrderStatus::Refunded], true));

        $this->assertNotEmpty($refunded);
        $refunded->each(function (Order $order): void {
            $this->assertSame($order->total_cents, $order->refunded_cents);
            $this->assertSame($order->refunded_cents, (int) $order->refunds_sum_amount_cents);
        });
        $this->assertTrue($settled->every(fn (Order $order): bool => $order->payment !== null));
        $this->assertTrue($orders->diff($refunded)->every(fn (Order $order): bool => $order->refunded_cents === 0));
    }

    public function test_should_give_catalogue_products_local_images_when_seeding(): void
    {
        $disk = Storage::fake('public');

        $this->seed();

        $withImages = Product::query()->whereNotNull('image_path')->get();
        $this->assertSame(Product::query()->count(), $withImages->count());
        $withImages->each(function (Product $product) use ($disk): void {
            $this->assertTrue($disk->exists($product->image_path));
            $this->assertStringStartsWith('<svg', $disk->get($product->image_path));
            $this->assertStringNotContainsString('%TONE%', $disk->get($product->image_path));
        });
        $this->assertNotNull(Product::query()->where('name->en', 'Café & Co desk lamp, brass')->value('image_path'));
    }

    public function test_should_colour_product_images_by_their_variant_when_seeding(): void
    {
        $disk = Storage::fake('public');

        $this->seed();

        $brass = Product::query()->where('name->en', 'like', '%desk lamp, brass')->whereNotNull('image_path')->firstOrFail();
        $black = Product::query()->where('name->en', 'like', '%desk lamp, matte black')->firstOrFail();
        $this->assertNotSame($disk->get($brass->image_path), $disk->get($black->image_path));
    }

    public function test_should_seed_galleries_translations_contacts_and_tags(): void
    {
        Storage::fake('public');
        $this->seed();
        $products = Product::query()->get();
        $this->assertSame([2, 3, 4], $products->map(fn (Product $product): int => $product->images->count())->unique()->sort()->values()->all());
        foreach ($products as $product) {
            $this->assertSame($product->image_path, $product->images->first()->path);
            $this->assertArrayHasKey('en', $product->name);
            $this->assertArrayHasKey('en', $product->description);
            foreach ($product->images as $image) {
                Storage::disk('public')->assertExists($image->path);
                $this->assertSame(64, $image->width);
                $this->assertSame(64, $image->height);
            }
        }
        $this->assertTrue($products->contains(fn (Product $product): bool => isset($product->name['de'], $product->name['ru'])));
        $this->assertTrue($products->contains(fn (Product $product): bool => $product->tags->count() > 1));
        $this->assertSame([], Tag::query()->doesntHave('products')->pluck('name')->all());
        $customers = Customer::query()->get();
        $this->assertTrue($customers->contains(fn (Customer $customer): bool => $customer->phones === [] && $customer->socials === []));
        $this->assertTrue($customers->contains(fn (Customer $customer): bool => count($customer->phones) > 1 && count($customer->socials) > 1));
    }

    public function test_should_translate_most_products_and_leave_some_locales_missing(): void
    {
        Storage::fake('public');
        $this->seed();
        $products = Product::query()->get();
        $complete = $products->filter(fn (Product $product): bool => isset($product->name['de'], $product->name['ru'], $product->description['de'], $product->description['ru']));
        $this->assertGreaterThan($products->count() * 3 / 4, $complete->count());
        $this->assertTrue($products->contains(fn (Product $product): bool => ! isset($product->name['de'])));
        $this->assertTrue($products->contains(fn (Product $product): bool => ! isset($product->description['ru'])));
        $this->assertGreaterThan(20, $complete->map(fn (Product $product): string => $product->description['de'])->unique()->count());
        $this->assertNotSame($complete->first()->description['de'], $complete->first()->description['en']);
    }

    public function test_should_spread_customer_socials_across_networks(): void
    {
        Storage::fake('public');
        $this->seed();
        $customers = Customer::query()->get();
        $leading = $customers->filter(fn (Customer $customer): bool => $customer->socials !== [])->map(fn (Customer $customer): string => $customer->socials[0]['network'])->unique();
        $all = $customers->flatMap(fn (Customer $customer): array => array_column($customer->socials, 'network'))->unique()->sort()->values()->all();
        $this->assertGreaterThan(4, $leading->count());
        $this->assertSame(['facebook', 'github', 'instagram', 'linkedin', 'tiktok', 'x', 'youtube'], $all);
        $this->assertGreaterThan(2, $customers->map(fn (Customer $customer): int => count($customer->socials))->unique()->count());
    }

    private function fingerprint(): array
    {
        return [
            Product::query()->orderBy('id')->get(['name', 'price_cents', 'status'])->toArray(),
            Customer::query()->orderBy('id')->pluck('email')->all(),
            Order::query()->orderBy('id')->get(['total_cents', 'placed_on', 'payment'])->toArray(),
        ];
    }

    private function destroyFakerGeneratorsOfPreviousTests(): void
    {
        gc_collect_cycles();
    }
}
