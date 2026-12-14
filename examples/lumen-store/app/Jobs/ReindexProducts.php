<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Enums\JobStatus;
use App\Models\JobOperation;
use App\Models\Product;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

final class ReindexProducts implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public function __construct(public readonly string $operationId) {}

    public function handle(): void
    {
        $operation = JobOperation::query()->findOrFail($this->operationId);
        $operation->update(['status' => JobStatus::Running, 'progress' => 0, 'message' => 'Indexing products.']);
        $total = Product::query()->count();
        $indexed = 0;
        $checksum = hash_init('sha256');
        foreach (Product::query()->without(['images', 'tags'])->lazyById(25) as $product) {
            hash_update($checksum, json_encode([$product->id, $product->name, $product->description], JSON_THROW_ON_ERROR));
            $indexed++;
            if ($indexed % 25 === 0) {
                $operation->update(['progress' => min(99, (int) floor($indexed / max(1, $total) * 100)), 'message' => "Indexed {$indexed} products."]);
            }
        }
        $operation->update(['status' => JobStatus::Succeeded, 'progress' => 100, 'message' => "Indexed {$indexed} products.", 'result' => ['indexed' => $indexed, 'checksum' => hash_final($checksum)]]);
    }

    public function failed(?Throwable $exception): void
    {
        JobOperation::query()->whereKey($this->operationId)->update(['status' => JobStatus::Failed, 'message' => 'Product indexing failed. Please try again.', 'result' => null]);
    }
}
