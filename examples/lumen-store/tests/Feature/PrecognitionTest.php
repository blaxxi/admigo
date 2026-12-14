<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class PrecognitionTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    private const LOCAL_ORIGIN = 'http://localhost:5173';

    private const EXPOSED_HEADERS = ['Precognition', 'Precognition-Success', 'Vary', 'Location'];

    private const TAKEN_EMAIL = 'ada@lovelace.test';

    public function test_should_validate_without_creating_when_store_is_precognitive(): void
    {
        $this->actingAsAdmin();

        $this->precognitive()
            ->postJson('/api/products', $this->productPayload())
            ->assertNoContent()
            ->assertHeader('Precognition', 'true')
            ->assertHeader('Precognition-Success', 'true');

        $this->assertDatabaseCount('products', 0);
    }

    public function test_should_validate_only_listed_fields_when_store_lists_them(): void
    {
        $this->actingAsAdmin();

        $this->precognitive('name')
            ->postJson('/api/products', ['name' => ['en' => 'Desk lamp'], 'price' => -1])
            ->assertNoContent()
            ->assertHeader('Precognition-Success', 'true');

        $this->precognitive('price')
            ->postJson('/api/products', ['name' => ['en' => 'Desk lamp'], 'price' => -1])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['price']);

        $this->assertDatabaseCount('products', 0);
    }

    public function test_should_report_taken_email_when_customer_store_is_precognitive(): void
    {
        $this->actingAsAdmin();
        Customer::factory()->create(['email' => self::TAKEN_EMAIL]);

        $this->precognitive()
            ->postJson('/api/customers', ['name' => 'Ada', 'email' => self::TAKEN_EMAIL])
            ->assertUnprocessable()
            ->assertHeader('Precognition', 'true')
            ->assertOnlyJsonValidationErrors(['email']);

        $this->assertDatabaseCount('customers', 1);
    }

    public function test_should_return_field_errors_without_saving_when_update_is_precognitive(): void
    {
        $this->actingAsAdmin();
        Customer::factory()->create(['email' => self::TAKEN_EMAIL]);
        $customer = Customer::factory()->create(['name' => 'Grace']);

        $this->precognitive()
            ->putJson("/api/customers/{$customer->id}", ['name' => '', 'email' => self::TAKEN_EMAIL])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['name', 'email']);

        $this->precognitive()
            ->putJson("/api/products/{$this->product()->id}", ['name' => ['en' => 'Renamed']])
            ->assertNoContent();

        $this->assertSame('Grace', $customer->fresh()->name);
        $this->assertDatabaseMissing('products', ['name->en' => 'Renamed']);
    }

    public function test_should_validate_without_saving_when_multipart_update_with_image_is_precognitive(): void
    {
        $this->actingAsAdmin();
        Storage::fake('public');
        $product = Product::factory()->create(['name' => ['en' => 'Original'], 'image_path' => null]);

        $this->precognitive()
            ->post("/api/products/{$product->id}", [
                '_method' => 'PUT',
                'name' => ['en' => 'Renamed'],
                'image' => UploadedFile::fake()->image('lamp.jpg'),
            ], ['Accept' => 'application/json'])
            ->assertNoContent()
            ->assertHeader('Precognition-Success', 'true');

        $this->assertSame('Original', $product->fresh()->name['en']);
        $this->assertNull($product->fresh()->image_path);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_should_forbid_precognitive_product_store_when_role_is_support(): void
    {
        $this->actingAsRole(Role::Support);

        $this->precognitive()
            ->postJson('/api/products', $this->productPayload())
            ->assertForbidden();
    }

    public function test_should_expose_precognition_headers_when_request_is_cross_origin(): void
    {
        $this->actingAsAdmin();

        $exposed = $this->precognitive()
            ->withHeader('Origin', self::LOCAL_ORIGIN)
            ->postJson('/api/products', $this->productPayload())
            ->assertNoContent()
            ->headers->get('Access-Control-Expose-Headers');

        $this->assertEqualsCanonicalizing(self::EXPOSED_HEADERS, array_map(trim(...), explode(',', (string) $exposed)));
    }

    private function precognitive(?string $fields = null): static
    {
        $headers = ['Precognition' => 'true'];

        if ($fields !== null) {
            $headers['Precognition-Validate-Only'] = $fields;
        }

        return $this->withHeaders($headers);
    }

    private function product(): Product
    {
        return Product::factory()->create();
    }

    private function productPayload(): array
    {
        return [
            'name' => ['en' => 'Desk lamp'],
            'description' => ['en' => 'Adjustable desk light.'],
            'price' => 49.9,
            'status' => 'active',
            'category_id' => Category::factory()->create()->id,
        ];
    }
}
