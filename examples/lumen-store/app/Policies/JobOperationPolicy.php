<?php

declare(strict_types=1);

namespace App\Policies;

use App\Enums\Permission;
use App\Models\User;

final class JobOperationPolicy
{
    public function view(User $user): bool
    {
        return $user->hasPermission(Permission::JobsView);
    }
}
