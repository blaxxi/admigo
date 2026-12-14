<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class MalformedInputTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    private const OVERSIZED_ID = '99999999999999999999';

    private const MAX_IDS = 100;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsAdmin();
    }

    public static function malformedRouteIds(): array
    {
        $routes = [
            'product' => ['GET', '/api/products/%s'],
            'category' => ['GET', '/api/categories/%s'],
            'customer' => ['GET', '/api/customers/%s'],
            'order' => ['GET', '/api/orders/%s'],
            'order refund' => ['POST', '/api/orders/%s/refund'],
            'product update' => ['PUT', '/api/products/%s'],
            'customer delete' => ['DELETE', '/api/customers/%s'],
        ];
        $ids = ['letters' => 'abc', 'oversized' => self::OVERSIZED_ID];
        $cases = [];

        foreach ($routes as $routeName => [$method, $route]) {
            foreach ($ids as $idName => $id) {
                $cases["{$routeName} with {$idName}"] = [$method, sprintf($route, $id)];
            }
        }

        return $cases;
    }

    public static function listPaths(): array
    {
        return [
            'products' => ['/api/products'],
            'categories' => ['/api/categories'],
            'customers' => ['/api/customers'],
            'orders' => ['/api/orders'],
            'users' => ['/api/users'],
        ];
    }

    #[DataProvider('malformedRouteIds')]
    public function test_should_return_not_found_when_route_id_is_not_a_bounded_number(string $method, string $uri): void
    {
        $this->json($method, $uri)->assertNotFound();
    }

    #[DataProvider('listPaths')]
    public function test_should_reject_id_filter_when_an_id_is_oversized(string $path): void
    {
        $this->getJson($path.'?filter[id]=1,'.self::OVERSIZED_ID)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter.id']);
    }

    #[DataProvider('listPaths')]
    public function test_should_reject_id_filter_when_it_lists_too_many_ids(string $path): void
    {
        $ids = implode(',', range(1, self::MAX_IDS + 1));

        $this->getJson($path.'?filter[id]='.$ids)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter.id' => 'at most 100']);
    }

    public function test_should_accept_id_filter_when_it_lists_the_maximum_number_of_ids(): void
    {
        $ids = implode(',', range(1, self::MAX_IDS));

        $this->getJson('/api/products?filter[id]='.$ids)->assertOk();
    }

    public function test_should_reject_selection_filter_when_id_list_is_too_long(): void
    {
        $this->postJson('/api/products/bulk-delete', [
            'selection' => ['filter' => ['id' => implode(',', range(1, self::MAX_IDS + 1))]],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['selection.filter.id']);
    }

    public function test_should_name_allowed_filters_when_filter_key_is_unknown(): void
    {
        $this->getJson('/api/products?filter[unknown]=1')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter' => 'The filter field may only contain: id, status, category_id, rating, search, name, description, tags.']);
    }

    public function test_should_name_allowed_filters_when_selection_filter_key_is_unknown(): void
    {
        $this->postJson('/api/products/bulk-delete', ['selection' => ['filter' => ['unknown' => 1]]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['selection.filter' => 'may only contain: id, status, category_id, rating, search, name, description, tags.']);
    }

    public function test_should_reject_selection_when_it_lists_too_many_ids(): void
    {
        $this->postJson('/api/products/bulk-delete', [
            'selection' => ['ids' => range(1, self::MAX_IDS + 1)],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['selection.ids']);
    }

    public function test_should_reject_selection_when_it_excludes_too_many_ids(): void
    {
        $this->postJson('/api/products/bulk-delete', [
            'selection' => ['filter' => ['status' => 'draft'], 'except' => range(1, self::MAX_IDS + 1)],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['selection.except']);
    }

    public function test_should_accept_selection_when_it_lists_the_maximum_number_of_ids(): void
    {
        $this->postJson('/api/products/bulk-delete', [
            'selection' => ['ids' => range(1, self::MAX_IDS)],
        ])->assertOk();
    }
}
