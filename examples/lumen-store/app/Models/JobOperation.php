<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\JobStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['status', 'progress', 'message', 'result'])]
final class JobOperation extends Model
{
    use HasUuids;

    protected $attributes = ['status' => 'queued', 'progress' => 0, 'message' => 'Waiting to index products.'];

    protected function casts(): array
    {
        return ['status' => JobStatus::class, 'progress' => 'integer', 'result' => 'array'];
    }

    public function url(): string
    {
        return route('jobs.show', $this->id);
    }
}
