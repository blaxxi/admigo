<?php

declare(strict_types=1);

namespace App\Policies;

use App\Enums\Permission;
use App\Models\User;

final class CustomerPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasPermission(Permission::CustomersView);
    }

    public function view(User $user): bool
    {
        return $user->hasPermission(Permission::CustomersView);
    }

    public function create(User $user): bool
    {
        return $user->hasPermission(Permission::CustomersCreate);
    }

    public function update(User $user): bool
    {
        return $user->hasPermission(Permission::CustomersUpdate);
    }

    public function delete(User $user): bool
    {
        return $user->hasPermission(Permission::CustomersDelete);
    }
}
