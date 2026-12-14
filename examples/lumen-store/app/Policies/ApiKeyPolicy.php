<?php

declare(strict_types=1);

namespace App\Policies;

use App\Enums\Permission;
use App\Models\User;

final class ApiKeyPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasPermission(Permission::ApiKeysManage);
    }

    public function create(User $user): bool
    {
        return $this->viewAny($user);
    }

    public function delete(User $user): bool
    {
        return $this->viewAny($user);
    }
}
