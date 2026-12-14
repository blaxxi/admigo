<?php

declare(strict_types=1);

namespace App\Enums;

enum Role: string
{
    case Admin = 'admin';
    case Manager = 'manager';
    case Support = 'support';

    public function grants(Permission $permission): bool
    {
        return in_array($permission, $this->granted(), true);
    }

    public function permissions(): array
    {
        return array_map(fn (Permission $permission): string => $permission->value, $this->granted());
    }

    private function granted(): array
    {
        return match ($this) {
            self::Admin => Permission::cases(),
            self::Manager => array_values(array_filter(
                Permission::cases(),
                fn (Permission $permission): bool => ! in_array($permission, [Permission::UsersManage, Permission::ProductsReindex, Permission::ApiKeysManage], true),
            )),
            self::Support => [
                Permission::ProductsView,
                Permission::CustomersView,
                Permission::OrdersView,
                Permission::TagsView,
                Permission::JobsView,
            ],
        };
    }
}
