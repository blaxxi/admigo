<?php

declare(strict_types=1);

namespace Tests\Support;

use Illuminate\Filesystem\LocalFilesystemAdapter;
use Illuminate\Support\Facades\DB;

final class TransactionLevelRecordingDisk extends LocalFilesystemAdapter
{
    public array $deleteLevels = [];

    public static function replacing(LocalFilesystemAdapter $disk): self
    {
        return new self($disk->getDriver(), $disk->getAdapter(), $disk->getConfig());
    }

    public function delete($paths): bool
    {
        $this->deleteLevels[] = DB::transactionLevel();

        return parent::delete($paths);
    }
}
