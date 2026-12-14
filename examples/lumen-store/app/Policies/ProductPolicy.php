<?php

declare(strict_types=1);

namespace App\Policies;

use App\Enums\Permission;
use App\Models\User;

final class ProductPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasPermission(Permission::ProductsView);
    }

    public function view(User $user): bool
    {
        return $user->hasPermission(Permission::ProductsView);
    }

    public function create(User $user): bool
    {
        return $user->hasPermission(Permission::ProductsCreate);
    }

    public function update(User $user): bool
    {
        return $user->hasPermission(Permission::ProductsUpdate);
    }

    public function delete(User $user): bool
    {
        return $user->hasPermission(Permission::ProductsDelete);
    }

    public function reindex(User $user): bool
    {
        return $user->hasPermission(Permission::ProductsReindex);
    }

    public function bulk(User $user): bool
    {
        return $user->hasPermission(Permission::ProductsBulk);
    }
}
