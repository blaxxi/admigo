<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class CatalogueMigrationTest extends TestCase
{
    use DatabaseMigrations;

    public function test_upgrade_preserves_translations_and_primary_image(): void
    {
        $migration = require database_path('migrations/2026_11_13_100000_add_catalogue_features.php');
        $migration->down();
        Storage::fake('public');
        $path = UploadedFile::fake()->image('legacy.jpg', 120, 80)->store('products', 'public');
        $category = DB::table('categories')->insertGetId(['name' => 'Lighting']);
        $id = DB::table('products')->insertGetId(['name' => 'Legacy lamp', 'description' => 'A brass lamp.', 'price_cents' => 1200, 'status' => 'draft', 'category_id' => $category, 'image_path' => $path]);
        $migration->up();
        $this->assertDatabaseHas('products', ['id' => $id, 'name->en' => 'Legacy lamp', 'description->en' => 'A brass lamp.']);
        $this->assertDatabaseHas('product_images', ['product_id' => $id, 'path' => $path, 'width' => 120, 'height' => 80, 'position' => 0]);
        $migration->down();
        $this->assertDatabaseHas('products', ['id' => $id, 'name' => 'Legacy lamp', 'description' => 'A brass lamp.', 'image_path' => $path]);
        $migration->up();
    }
}
