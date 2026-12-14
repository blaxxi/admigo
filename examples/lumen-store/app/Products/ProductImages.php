<?php

declare(strict_types=1);

namespace App\Products;

use App\Models\Product;
use App\Models\ProductImage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;

final class ProductImages
{
    public function saveWith(Product $product, ?UploadedFile $image): void
    {
        if ($image === null) {
            $product->save();

            return;
        }

        [$width, $height] = $this->dimensions($image);
        $path = $image->store('products', 'public');
        try {
            $previous = DB::transaction(function () use ($product, $path, $width, $height): ?string {
                $previous = null;
                if ($product->exists) {
                    $previous = Product::query()->lockForUpdate()->findOrFail($product->id)->image_path;
                }
                $product->image_path = $path;
                $product->save();
                $primary = $product->images()->first();
                $attributes = ['path' => $path, 'width' => $width, 'height' => $height, 'position' => 0];
                if ($primary === null) {
                    $product->images()->create($attributes);
                } else {
                    $primary->update($attributes);
                }

                return $previous;
            });
        } catch (Throwable $exception) {
            Storage::disk('public')->delete($path);

            throw $exception;
        }
        $this->deletePath($previous);
        $product->load('images');
    }

    public function add(Product $product, UploadedFile $file): ProductImage
    {
        [$width, $height] = $this->dimensions($file);
        $path = $file->store('products', 'public');
        try {
            return DB::transaction(function () use ($product, $path, $width, $height): ProductImage {
                $locked = Product::query()->lockForUpdate()->findOrFail($product->id);
                $position = $locked->images()->count();
                if ($position >= 100) {
                    throw ValidationException::withMessages(['image' => 'A product may have at most 100 images.']);
                }
                $image = $locked->images()->create(['path' => $path, 'width' => $width, 'height' => $height, 'position' => $position]);
                if ($position === 0) {
                    $locked->image_path = $path;
                    $locked->save();
                }

                return $image;
            });
        } catch (Throwable $exception) {
            Storage::disk('public')->delete($path);

            throw $exception;
        }
    }

    public function reorder(Product $product, array $ids): void
    {
        DB::transaction(function () use ($product, $ids): void {
            $locked = Product::query()->lockForUpdate()->findOrFail($product->id);
            $existing = $locked->images()->pluck('id')->all();
            $ids = array_map(intval(...), $ids);
            if (count($ids) !== count($existing) || array_diff($existing, $ids) !== []) {
                throw ValidationException::withMessages(['ids' => 'Include every image of this product exactly once.']);
            }
            $this->positions($locked, $ids);
        });
        $product->refresh();
    }

    public function remove(Product $product, ProductImage $image): void
    {
        $path = DB::transaction(function () use ($product, $image): string {
            $locked = Product::query()->lockForUpdate()->findOrFail($product->id);
            $current = $locked->images()->findOrFail($image->id);
            $current->delete();
            $this->positions($locked, $locked->images()->pluck('id')->all());

            return $current->path;
        });
        $this->deletePath($path);
    }

    public function destroy(Product $product): void
    {
        DB::transaction(function () use ($product): void {
            $locked = Product::query()->lockForUpdate()->findOrFail($product->id);
            $locked->deleteUnlessReferenced();
            DB::afterCommit(fn () => $this->delete($locked));
        });
    }

    private function delete(Product $product): void
    {
        foreach ($product->images as $image) {
            $this->deletePath($image->path);
        }
        $this->deletePath($product->image_path);
    }

    private function dimensions(UploadedFile $file): array
    {
        return $file->dimensions() ?: throw ValidationException::withMessages(['image' => 'The image must have valid dimensions.']);
    }

    private function positions(Product $product, array $ids): void
    {
        foreach ($ids as $position => $id) {
            $product->images()->whereKey($id)->update(['position' => $position]);
        }
        $product->image_path = $product->images()->first()?->path;
        $product->save();
    }

    private function deletePath(?string $path): void
    {
        if ($path !== null && ! ProductImage::query()->where('path', $path)->exists() && ! Product::query()->where('image_path', $path)->exists()) {
            Storage::disk('public')->delete($path);
        }
    }
}
