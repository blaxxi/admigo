<?php

declare(strict_types=1);

use App\Http\Controllers\Api\ApiKeyController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\CustomerEmailCheckController;
use App\Http\Controllers\Api\JobController;
use App\Http\Controllers\Api\MeController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\ProductBulkController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProductImageController;
use App\Http\Controllers\Api\ProductTagController;
use App\Http\Controllers\Api\ReindexProductsController;
use App\Http\Controllers\Api\TagController;
use App\Http\Controllers\Api\UserController;
use App\Rules\IdList;
use Illuminate\Foundation\Http\Middleware\HandlePrecognitiveRequests;
use Illuminate\Support\Facades\Route;

Route::patterns(array_fill_keys(['category', 'product', 'customer', 'order', 'image', 'tag', 'api_key'], IdList::ID_PATTERN));

Route::middleware('auth:sanctum')->group(function (): void {
    Route::post('products/reindex', ReindexProductsController::class)->name('products.reindex');
    Route::get('jobs/{job}', [JobController::class, 'show'])->whereUuid('job')->name('jobs.show');
    Route::apiResource('api-keys', ApiKeyController::class)->only(['index', 'store', 'destroy']);
    Route::patch('orders/{order}', [OrderController::class, 'update'])->name('orders.update');
    Route::get('me', MeController::class)->name('me');
    Route::get('users', [UserController::class, 'index'])->name('users.index');

    Route::apiResource('categories', CategoryController::class)->only(['index', 'show']);

    Route::get('products/aggregate', [ProductController::class, 'aggregate'])->name('products.aggregate');
    Route::post('products/bulk-archive', [ProductBulkController::class, 'archive'])->name('products.bulkArchive');
    Route::post('products/bulk-update', [ProductBulkController::class, 'update'])->name('products.bulkUpdate');
    Route::post('products/bulk-delete', [ProductBulkController::class, 'destroy'])->name('products.bulkDelete');
    Route::post('products/{product}/images', [ProductImageController::class, 'store'])->name('products.images.store');
    Route::put('products/{product}/images/order', [ProductImageController::class, 'order'])->name('products.images.order');
    Route::delete('products/{product}/images/{image}', [ProductImageController::class, 'destroy'])->name('products.images.destroy');
    Route::post('products/{product}/tags', [ProductTagController::class, 'store'])->name('products.tags.store');
    Route::put('products/{product}/tags', [ProductTagController::class, 'update'])->name('products.tags.update');
    Route::delete('products/{product}/tags/{tag}', [ProductTagController::class, 'destroy'])->name('products.tags.destroy');
    Route::apiResource('tags', TagController::class);
    Route::apiResource('products', ProductController::class)
        ->middlewareFor(['store', 'update'], HandlePrecognitiveRequests::class);

    Route::get('customers/aggregate', [CustomerController::class, 'aggregate'])->name('customers.aggregate');
    Route::post('customers/email-check', CustomerEmailCheckController::class)->name('customers.checkEmail');
    Route::apiResource('customers', CustomerController::class)
        ->middlewareFor(['store', 'update'], HandlePrecognitiveRequests::class);

    Route::get('orders/aggregate', [OrderController::class, 'aggregate'])->name('orders.aggregate');
    Route::apiResource('orders', OrderController::class)->only(['index', 'show']);
    Route::post('orders/{order}/refund', [OrderController::class, 'refund'])->name('orders.refund');
    Route::get('orders/{order}/refund-rules', [OrderController::class, 'refundRules'])->name('orders.refundRules');
});
