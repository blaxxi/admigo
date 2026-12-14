<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->json('localized_name')->nullable();
            $table->json('localized_description')->nullable();
        });
        DB::table('products')->orderBy('id')->each(function (object $product): void {
            DB::table('products')->where('id', $product->id)->update([
                'localized_name' => json_encode(['en' => $product->name], JSON_THROW_ON_ERROR),
                'localized_description' => json_encode(['en' => $product->description ?: 'Description pending.'], JSON_THROW_ON_ERROR),
            ]);
        });
        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn(['name', 'description']);
        });
        Schema::table('products', function (Blueprint $table): void {
            $table->renameColumn('localized_name', 'name');
            $table->renameColumn('localized_description', 'description');
        });
        Schema::table('customers', function (Blueprint $table): void {
            $table->json('phones')->default('[]');
            $table->json('socials')->default('[]');
        });
        Schema::create('product_images', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('path');
            $table->unsignedInteger('width');
            $table->unsignedInteger('height');
            $table->unsignedInteger('position');
            $table->timestamps();
            $table->index(['product_id', 'position']);
        });
        DB::table('products')->whereNotNull('image_path')->orderBy('id')->each(function (object $product): void {
            $disk = Storage::disk('public');
            $dimensions = false;
            if ($disk->exists($product->image_path)) {
                $dimensions = @getimagesize($disk->path($product->image_path));
                if ($dimensions === false && str_ends_with($product->image_path, '.svg') && preg_match('/viewBox="0 0 ([0-9]+) ([0-9]+)"/', $disk->get($product->image_path), $matches)) {
                    $dimensions = [(int) $matches[1], (int) $matches[2]];
                }
            }
            DB::table('product_images')->insert(['product_id' => $product->id, 'path' => $product->image_path, 'width' => $dimensions[0] ?? 0, 'height' => $dimensions[1] ?? 0, 'position' => 0, 'created_at' => $product->created_at, 'updated_at' => $product->updated_at]);
        });
        Schema::create('tags', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 60)->unique();
            $table->string('color', 20);
            $table->timestamps();
        });
        Schema::create('product_tag', function (Blueprint $table): void {
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tag_id')->constrained()->cascadeOnDelete();
            $table->primary(['product_id', 'tag_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_tag');
        Schema::dropIfExists('tags');
        Schema::dropIfExists('product_images');
        Schema::table('customers', fn (Blueprint $table) => $table->dropColumn(['phones', 'socials']));
        Schema::table('products', function (Blueprint $table): void {
            $table->string('plain_name', 120)->nullable();
            $table->text('plain_description')->nullable();
        });
        DB::table('products')->orderBy('id')->each(function (object $product): void {
            DB::table('products')->where('id', $product->id)->update([
                'plain_name' => json_decode($product->name, true, flags: JSON_THROW_ON_ERROR)['en'],
                'plain_description' => json_decode($product->description, true, flags: JSON_THROW_ON_ERROR)['en'],
            ]);
        });
        Schema::table('products', fn (Blueprint $table) => $table->dropColumn(['name', 'description']));
        Schema::table('products', function (Blueprint $table): void {
            $table->renameColumn('plain_name', 'name');
            $table->renameColumn('plain_description', 'description');
        });
    }
};
