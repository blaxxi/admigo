<?php

declare(strict_types=1);

namespace Tests\Concerns;

use App\Enums\Role;
use App\Models\User;

trait ActsAsStaff
{
    protected function actingAsAdmin(): User
    {
        return $this->actingAsRole(Role::Admin);
    }

    protected function actingAsRole(Role $role): User
    {
        $user = User::factory()->role($role)->create();

        $this->actingAs($user);

        return $user;
    }
}
