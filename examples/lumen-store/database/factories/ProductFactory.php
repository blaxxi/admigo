<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Enums\ProductStatus;
use App\Models\Category;
use App\Models\Product;
use Illuminate\Database\Eloquent\Factories\Factory;

final class ProductFactory extends Factory
{
    protected $model = Product::class;

    public function definition(): array
    {
        return [
            'name' => ['en' => ucfirst(fake()->words(3, true))],
            'description' => ['en' => fake()->sentence(12)],
            'price_cents' => fake()->numberBetween(500, 50000),
            'status' => fake()->randomElement(ProductStatus::cases()),
            'category_id' => Category::factory(),
        ];
    }
}
