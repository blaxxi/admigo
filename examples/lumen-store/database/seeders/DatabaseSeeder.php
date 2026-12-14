<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Enums\ProductStatus;
use App\Enums\Role;
use App\Models\ApiKey;
use App\Models\Category;
use App\Models\Customer;
use App\Models\JobOperation;
use App\Models\Order;
use App\Models\Product;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

final class DatabaseSeeder extends Seeder
{
    private const SEED = 20261108;

    private const PRODUCTS = 240;

    private const CUSTOMERS = 80;

    private const ORDERS = 600;

    private const UNICODE_PRODUCT_NAME = 'Café & Co desk lamp, brass';

    private const MAX_ITEMS_PER_ORDER = 3;

    private const MAX_QUANTITY = 4;

    private const PRODUCT_AGE_DAYS = 365;

    private const CUSTOMER_MIN_AGE_DAYS = 0;

    private const SIGNUP_LEAD_DAYS = 30;

    private const NEWCOMERS = 14;

    private const NEWCOMER_DAYS = 80;

    private const NEWCOMER_ORDERS = 3;

    private const CUSTOMER_MAX_AGE_DAYS = 900;

    private const FIRST_HOUR = 7;

    private const LAST_HOUR = 22;

    private const UNTOUCHED_PERCENT = 35;

    private const PRODUCT_EDIT_MINUTES = 43200;

    private const ACTIVE_PERCENT = 70;

    private const UNRATED_PERCENT = 15;

    private const RATING_PERCENTS = [5 => 30, 4 => 30, 3 => 15, 2 => 6, 1 => 4];

    private const IMAGE_DIRECTORY = 'products/seed';

    private const DRAFT_PERCENT = 20;

    private const SOCIAL_NETWORKS = ['instagram', 'x', 'linkedin', 'facebook', 'tiktok', 'youtube', 'github'];

    private const SOCIAL_COUNTS = [0, 1, 2, 1, 3, 0, 2, 4, 1, 2];

    public function run(): void
    {
        fake()->seed(self::SEED);
        fake()->unique(true);

        $this->seedStaff();
        $categoryIds = $this->seedCategories();
        $products = $this->seedProducts($categoryIds);
        $customerIds = Customer::factory()
            ->count(self::CUSTOMERS - self::NEWCOMERS)
            ->state(fn (): array => self::joined(now()->subDays(fake()->numberBetween(self::CUSTOMER_MIN_AGE_DAYS, self::CUSTOMER_MAX_AGE_DAYS))))
            ->create()
            ->modelKeys();
        $this->seedOrders($customerIds, $products);
        $this->signUpBeforeFirstOrder();
        $this->seedNewcomers();
        $this->seedContacts();
        $this->seedTags($products);
        $this->seedOperations();
    }

    private function seedContacts(): void
    {
        Customer::query()->orderBy('id')->get()->each(function (Customer $customer, int $index): void {
            $phones = [];
            for ($phone = 0; $phone < $index % 4; $phone++) {
                $phones[] = ['label' => ['mobile', 'work', 'home'][$phone], 'number' => $phone === 0 && $customer->phone !== null ? $customer->phone : '+44207946'.str_pad((string) ($index * 3 + $phone), 4, '0', STR_PAD_LEFT)];
            }
            $handle = Str::slug($customer->name, '.');
            $socials = [];
            for ($social = 0; $social < self::SOCIAL_COUNTS[$index % count(self::SOCIAL_COUNTS)]; $social++) {
                $network = self::SOCIAL_NETWORKS[($index * 3 + $social * 2) % count(self::SOCIAL_NETWORKS)];
                $socials[] = ['network' => $network, 'url' => self::socialUrl($network, $handle)];
            }
            Customer::withoutTimestamps(fn () => $customer->forceFill(['phones' => $phones, 'socials' => $socials])->saveQuietly());
        });
    }

    private static function socialUrl(string $network, string $handle): string
    {
        $dashed = str_replace('.', '-', $handle);

        return match ($network) {
            'instagram' => "https://instagram.com/{$handle}",
            'x' => 'https://x.com/'.str_replace('.', '_', $handle),
            'linkedin' => "https://www.linkedin.com/in/{$dashed}",
            'facebook' => "https://facebook.com/{$handle}",
            'tiktok' => "https://www.tiktok.com/@{$handle}",
            'youtube' => "https://www.youtube.com/@{$dashed}",
            'github' => "https://github.com/{$dashed}",
        };
    }

    private function seedTags(Collection $products): void
    {
        $tags = collect(['Bestseller' => 'amber', 'New arrival' => 'sky', 'Sustainable' => 'green', 'Handcrafted' => 'violet', 'Limited edition' => 'rose', 'Dimmable' => 'teal'])
            ->map(fn (string $color, string $name): Tag => Tag::query()->create(['name' => $name, 'color' => $color]))->values();
        foreach ($products as $index => $product) {
            $product->tags()->sync($tags->slice($index % $tags->count(), 1 + $index % 2)->pluck('id')->all());
        }
    }

    private function seedOperations(): void
    {
        foreach (['Warehouse sync', 'Product feed', 'Reporting export'] as $index => $name) {
            ApiKey::query()->create(['name' => $name, 'token_hash' => hash('sha256', "seed:{$name}"), 'last4' => ['f19a', '7bc2', 'd804'][$index], 'created_at' => now()->subDays(10 + $index * 14)]);
        }
        JobOperation::query()->forceCreate(['id' => '019a71a0-0000-7000-8000-000000000001', 'status' => 'succeeded', 'progress' => 100, 'message' => 'Indexed 240 products.', 'result' => ['indexed' => 240, 'checksum' => hash('sha256', 'seed-catalogue')], 'created_at' => now()->subDay(), 'updated_at' => now()->subDay()->addSeconds(3)]);
        JobOperation::query()->forceCreate(['id' => '019a71a0-0000-7000-8000-000000000002', 'status' => 'failed', 'progress' => 50, 'message' => 'Product indexing failed. Please try again.', 'created_at' => now()->subDays(2), 'updated_at' => now()->subDays(2)->addSeconds(2)]);
    }

    private function seedNewcomers(): void
    {
        Customer::factory()
            ->count(self::NEWCOMERS)
            ->state(fn (): array => self::joined(now()->subDays(fake()->numberBetween(1, self::NEWCOMER_DAYS))))
            ->create()
            ->each(function (Customer $customer): void {
                $candidates = Order::query()
                    ->where('created_at', '>', $customer->created_at)
                    ->orderBy('id')
                    ->pluck('id')
                    ->all();
                $picked = fake()->randomElements($candidates, min(count($candidates), fake()->numberBetween(0, self::NEWCOMER_ORDERS)));
                Order::query()->whereIn('id', $picked)->toBase()->update(['customer_id' => $customer->id]);
            });
    }

    private static function joined(Carbon $day): array
    {
        $created = $day->copy()->setTime(fake()->numberBetween(self::FIRST_HOUR, self::LAST_HOUR), fake()->numberBetween(0, 59), fake()->numberBetween(0, 59))->min(now());
        $age = (int) $created->diffInSeconds(now(), true);
        $updated = fake()->boolean(self::UNTOUCHED_PERCENT) ? $created : $created->copy()->addSeconds(fake()->numberBetween(0, $age))->min(now());

        return ['created_at' => $created, 'updated_at' => $updated];
    }

    private function signUpBeforeFirstOrder(): void
    {
        Customer::query()->orderBy('id')->each(function (Customer $customer): void {
            $first = $customer->orders()->min('created_at');
            if ($first === null || $customer->created_at->lessThan($first)) {
                return;
            }
            $customer->forceFill(self::joined(Carbon::parse($first)->subDays(fake()->numberBetween(1, self::SIGNUP_LEAD_DAYS))))->saveQuietly();
        });
    }

    private function seedStaff(): void
    {
        foreach (Role::cases() as $role) {
            User::factory()->create([
                'name' => ucfirst($role->value),
                'email' => "{$role->value}@lumen.test",
                'role' => $role,
            ]);
        }
    }

    private function seedCategories(): array
    {
        $children = [];
        foreach (Catalogue::TREE as $parentName => $lines) {
            $parent = Category::factory()->create(['name' => $parentName]);
            foreach (array_keys($lines) as $childName) {
                $children[$childName] = Category::factory()->for($parent, 'parent')->create(['name' => $childName])->id;
            }
        }

        return $children;
    }

    private function seedProducts(array $categoryIds): Collection
    {
        $catalogue = collect($categoryIds)
            ->flatMap(fn (int $id, string $category): array => array_map(
                fn (string $name): array => ['name' => $name, 'category' => $category],
                Catalogue::products($category),
            ))
            ->all();
        $rows = [
            ['name' => self::UNICODE_PRODUCT_NAME, 'category' => array_key_first($categoryIds)],
            ...array_slice(fake()->shuffleArray($catalogue), 0, self::PRODUCTS - 1),
        ];

        return collect($rows)->map(function (array $row, int $index) use ($categoryIds): Product {
            [$low, $high] = Catalogue::cents($row['category']);
            $created = now()->subDays(fake()->numberBetween(30, self::PRODUCT_AGE_DAYS))->subMinutes(fake()->numberBetween(0, 1439));

            $product = Product::factory()->create([
                'name' => CatalogueTranslations::name($row['name'], $index),
                'price_cents' => intdiv(fake()->numberBetween($low, $high), 100) * 100 + fake()->randomElement(Catalogue::PRICE_ENDINGS),
                'status' => $this->productStatus(),
                'rating' => $this->productRating(),
                'category_id' => $categoryIds[$row['category']],
                'description' => CatalogueTranslations::description($row['category'], $index),
                'image_path' => $this->seedImage($row['category'], $row['name']),
                'created_at' => $created,
                'updated_at' => now()->subMinutes(fake()->numberBetween(5, self::PRODUCT_EDIT_MINUTES)),
            ]);
            $variants = Catalogue::products($row['category']);
            for ($position = 0; $position < 2 + $index % 3; $position++) {
                $path = $position === 0 ? $product->image_path : $this->seedImage($row['category'], $variants[($index + $position) % count($variants)]);
                $product->images()->create(['path' => $path, 'width' => 64, 'height' => 64, 'position' => $position]);
            }

            return $product;
        });
    }

    private function seedImage(string $category, string $name): ?string
    {
        $image = Catalogue::image($category, $name);
        if ($image === null) {
            return null;
        }
        $path = self::IMAGE_DIRECTORY.'/'.$image['file'];
        $disk = Storage::disk('public');
        if (! $disk->exists($path)) {
            $template = (string) file_get_contents(__DIR__."/images/{$image['kind']}.svg");
            $disk->put($path, str_replace('%TONE%', $image['tone'], $template));
        }

        return $path;
    }

    private function productRating(): ?int
    {
        $roll = fake()->numberBetween(1, 100) - self::UNRATED_PERCENT;
        foreach (self::RATING_PERCENTS as $rating => $percent) {
            if ($roll <= $percent) {
                return $roll > 0 ? $rating : null;
            }
            $roll -= $percent;
        }

        return null;
    }

    private function productStatus(): ProductStatus
    {
        $roll = fake()->numberBetween(1, 100);

        return match (true) {
            $roll <= self::ACTIVE_PERCENT => ProductStatus::Active,
            $roll <= self::ACTIVE_PERCENT + self::DRAFT_PERCENT => ProductStatus::Draft,
            default => ProductStatus::Archived,
        };
    }

    private function seedOrders(array $customerIds, Collection $products): void
    {
        for ($index = 0; $index < self::ORDERS; $index++) {
            $items = collect(fake()->randomElements($products->all(), fake()->numberBetween(1, self::MAX_ITEMS_PER_ORDER)))
                ->mapWithKeys(fn (Product $product): array => [$product->id => [
                    'quantity' => fake()->numberBetween(1, self::MAX_QUANTITY),
                    'unit_price_cents' => $product->price_cents,
                ]]);

            Order::factory()
                ->create([
                    'customer_id' => fake()->randomElement($customerIds),
                    'total_cents' => $items->sum(fn (array $item): int => $item['quantity'] * $item['unit_price_cents']),
                ])
                ->products()
                ->attach($items->all());
        }
    }
}
