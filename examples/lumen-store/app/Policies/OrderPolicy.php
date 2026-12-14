<?php

declare(strict_types=1);

namespace App\Policies;

use App\Enums\Permission;
use App\Models\User;

final class OrderPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasPermission(Permission::OrdersView);
    }

    public function view(User $user): bool
    {
        return $user->hasPermission(Permission::OrdersView);
    }

    public function update(User $user): bool
    {
        return $user->hasPermission(Permission::OrdersUpdate);
    }

    public function refund(User $user): bool
    {
        return $user->hasPermission(Permission::OrdersRefund);
    }
}
