<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class CategoriesApiTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    public function test_should_reject_request_when_unauthenticated(): void
    {
        $this->getJson('/api/categories')->assertUnauthorized();
    }

    public function test_should_list_categories_with_pagination_meta_when_authenticated(): void
    {
        $this->actingAsAdmin();
        Category::factory()->count(3)->create();

        $this->getJson('/api/categories')
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('meta.total', 3)
            ->assertJsonStructure(['data' => [['id', 'name', 'parent_id']], 'meta' => ['total', 'per_page', 'current_page', 'last_page'], 'links']);
    }

    public function test_should_return_children_when_filtering_by_parent(): void
    {
        $this->actingAsAdmin();
        $parent = Category::factory()->create();
        $child = Category::factory()->for($parent, 'parent')->create();
        Category::factory()->create();

        $this->getJson("/api/categories?filter[parent_id]={$parent->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $child->id);
    }

    public function test_should_show_category_when_it_exists(): void
    {
        $this->actingAsAdmin();
        $category = Category::factory()->create(['name' => 'Lighting']);

        $this->getJson("/api/categories/{$category->id}")
            ->assertOk()
            ->assertJsonPath('data.name', 'Lighting');
    }
}
