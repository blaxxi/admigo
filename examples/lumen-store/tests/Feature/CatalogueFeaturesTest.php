<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Products\ProductImages;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\ActsAsStaff;
use Tests\TestCase;

final class CatalogueFeaturesTest extends TestCase
{
    use ActsAsStaff;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->actingAsAdmin();
    }

    public function test_gallery_upload_reorder_delete_and_scope(): void
    {
        Storage::fake('public');
        $product = Product::factory()->create();
        $other = Product::factory()->create();
        $ids = [];
        foreach (['lamp.jpg', 'detail.png'] as $file) {
            $response = $this->post("/api/products/{$product->id}/images", ['image' => UploadedFile::fake()->image($file, 640, 480)], ['Accept' => 'application/json'])
                ->assertCreated()->assertJsonPath('data.width', 640)->assertJsonPath('data.height', 480);
            $ids[] = $response->json('data.id');
        }
        $this->getJson("/api/products/{$product->id}")->assertJsonPath('data.images.*.id', $ids);
        $this->putJson("/api/products/{$product->id}/images/order", ['ids' => array_reverse($ids)])->assertOk()
            ->assertJsonPath('data.images.*.id', array_reverse($ids))->assertJsonPath('data.images.*.position', [0, 1]);
        $this->putJson("/api/products/{$product->id}/images/order", ['ids' => [$ids[0], $ids[0]]])->assertUnprocessable();
        $this->putJson("/api/products/{$product->id}/images/order", ['ids' => [$ids[0]]])->assertUnprocessable();
        $this->deleteJson("/api/products/{$other->id}/images/{$ids[0]}")->assertNotFound();
        $this->deleteJson("/api/products/{$product->id}/images/{$ids[1]}")->assertNoContent();
        $remaining = $this->getJson("/api/products/{$product->id}")->assertJsonCount(1, 'data.images');
        $this->assertSame($remaining->json('data.images.0.url'), $remaining->json('data.image_url'));
        $this->deleteJson("/api/products/{$product->id}/images/{$ids[0]}")->assertNoContent();
        $this->getJson("/api/products/{$product->id}")->assertJsonPath('data.image_url', null);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_gallery_rejects_invalid_files_and_support_writes(): void
    {
        Storage::fake('public');
        $product = Product::factory()->create();
        foreach ([UploadedFile::fake()->image('huge.jpg')->size(5121), UploadedFile::fake()->image('animation.gif'), UploadedFile::fake()->create('text.png', 1, 'text/plain')] as $file) {
            $this->post("/api/products/{$product->id}/images", ['image' => $file], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('image');
        }
        $this->actingAsRole(Role::Support);
        $this->postJson("/api/products/{$product->id}/images")->assertForbidden();
        $this->putJson("/api/products/{$product->id}/images/order", ['ids' => []])->assertForbidden();
    }

    public function test_rejects_truncated_images_without_storing_files(): void
    {
        Storage::fake('public');
        $product = Product::factory()->create();
        $file = UploadedFile::fake()->createWithContent('broken.jpg', hex2bin('ffd8ffe000104a46494600010100000100010000'));
        $this->post("/api/products/{$product->id}/images", ['image' => $file], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post("/api/products/{$product->id}", ['_method' => 'PUT', 'image' => $file], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_reads_valid_dimensions_when_jpeg_has_extraneous_bytes(): void
    {
        Storage::fake('public');
        $product = Product::factory()->create();
        $source = UploadedFile::fake()->image('source.jpg', 32, 32);
        $jpeg = file_get_contents($source->getPathname());
        $file = UploadedFile::fake()->createWithContent('extra.jpg', substr($jpeg, 0, 20).str_repeat('x', 16).substr($jpeg, 20));
        $this->post("/api/products/{$product->id}/images", ['image' => $file], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.width', 32)->assertJsonPath('data.height', 32);
        $this->post("/api/products/{$product->id}", ['_method' => 'PUT', 'image' => $file], ['Accept' => 'application/json'])->assertOk();
        $this->assertCount(1, Storage::disk('public')->allFiles());
    }

    public function test_image_cleanup_uses_current_paths_even_with_stale_models(): void
    {
        Storage::fake('public');
        $service = app(ProductImages::class);
        $product = Product::factory()->create();
        $service->saveWith($product, UploadedFile::fake()->image('first.jpg'));
        $stale = $product->fresh();
        $service->saveWith($product, UploadedFile::fake()->image('second.jpg'));
        $service->saveWith($stale, UploadedFile::fake()->image('third.jpg'));
        $this->assertCount(1, Storage::disk('public')->allFiles());
        $image = $product->images()->firstOrFail();
        $service->saveWith($product->fresh(), UploadedFile::fake()->image('fourth.jpg'));
        $service->remove($product, $image);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_localized_fields_search_sort_and_validation(): void
    {
        $payload = ['name' => ['en' => 'Zebra lamp', 'de' => 'Schreibtischlicht', 'ru' => 'Светильник'], 'description' => ['en' => 'Warm desk light', 'de' => 'Messingfuß'], 'price' => 15, 'status' => 'draft', 'category_id' => Category::factory()->create()->id];
        $id = $this->postJson('/api/products', $payload)->assertCreated()->assertJsonPath('data.name', $payload['name'])->json('data.id');
        $first = $this->postJson('/api/products', [...$payload, 'name' => ['en' => 'Amber lamp'], 'description' => ['en' => 'Glass shade']])->assertCreated()->json('data.id');
        foreach (['Schreibtisch', 'Светильник', 'Messingfuß'] as $search) {
            $this->getJson('/api/products?'.http_build_query(['filter' => ['search' => $search]]))->assertOk()->assertJsonPath('data.*.id', [$id]);
        }
        $this->getJson('/api/products?'.http_build_query(['filter' => ['name' => 'Schreibtisch']]))->assertOk()->assertJsonPath('data.*.id', [$id]);
        $this->getJson('/api/products?'.http_build_query(['filter' => ['description' => 'Messingfuß']]))->assertOk()->assertJsonPath('data.*.id', [$id]);
        $this->getJson('/api/products?sort=name')->assertOk()->assertJsonPath('data.*.id', [$first, $id]);
        $this->postJson('/api/products', [...$payload, 'name' => ['de' => 'Lampe']])->assertUnprocessable()->assertJsonValidationErrors('name.en');
        $this->putJson("/api/products/{$id}", ['name' => ['en' => 'New', 'fr' => 'Lampe']])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->putJson("/api/products/{$id}", ['description' => ['ru' => 'Текст']])->assertUnprocessable()->assertJsonValidationErrors('description.en');
        $this->putJson("/api/products/{$id}", ['name' => 'Legacy string'])->assertUnprocessable();
    }

    public function test_customer_contact_arrays_and_item_errors(): void
    {
        $customer = Customer::factory()->create();
        $contacts = ['phones' => [['label' => 'mobile', 'number' => '+4915112345678'], ['label' => 'work', 'number' => '+442079460123']], 'socials' => [['network' => 'github', 'url' => 'https://github.com/example']]];
        $this->putJson("/api/customers/{$customer->id}", $contacts)->assertOk()->assertJsonPath('data.phones', $contacts['phones'])->assertJsonPath('data.socials', $contacts['socials']);
        $this->putJson("/api/customers/{$customer->id}", ['phones' => [$contacts['phones'][0], $contacts['phones'][0]]])->assertUnprocessable()->assertJsonValidationErrors('phones.1.number');
        $this->putJson("/api/customers/{$customer->id}", ['phones' => [['label' => 'fax', 'number' => '123']], 'socials' => [['network' => 'unknown', 'url' => 'javascript:alert(1)']]])->assertUnprocessable()->assertJsonValidationErrors(['phones.0.label', 'phones.0.number', 'socials.0.network', 'socials.0.url']);
        $this->putJson("/api/customers/{$customer->id}", ['phones' => array_fill(0, 6, $contacts['phones'][0]), 'socials' => array_fill(0, 7, $contacts['socials'][0])])->assertUnprocessable()->assertJsonValidationErrors(['phones', 'socials']);
        $this->putJson("/api/customers/{$customer->id}", ['phones' => [], 'socials' => []])->assertOk()->assertJsonPath('data.phones', [])->assertJsonPath('data.socials', []);
        $this->actingAsRole(Role::Support);
        $this->putJson("/api/customers/{$customer->id}", $contacts)->assertForbidden();
    }

    public function test_tag_crud_attach_sync_detach_and_filter(): void
    {
        $this->actingAsRole(Role::Manager);
        $product = Product::factory()->create();
        Product::factory()->create();
        $tag = $this->postJson('/api/tags', ['name' => 'Bestseller', 'color' => 'amber'])->assertCreated()->json('data.id');
        $second = $this->postJson('/api/tags', ['name' => 'Sustainable', 'color' => 'green'])->assertCreated()->json('data.id');
        $this->getJson('/api/tags')->assertOk()->assertJsonPath('meta.total', 2);
        $this->getJson("/api/tags/{$tag}")->assertOk();
        $this->putJson("/api/tags/{$tag}", ['name' => 'Popular'])->assertOk()->assertJsonPath('data.name', 'Popular');
        $this->postJson("/api/products/{$product->id}/tags", ['ids' => [$tag, $second]])->assertOk()->assertJsonCount(2, 'data.tags');
        $this->postJson("/api/products/{$product->id}/tags", ['ids' => [$tag]])->assertOk()->assertJsonCount(2, 'data.tags');
        $this->getJson("/api/products?filter[tags][in]={$tag},{$second}")->assertOk()->assertJsonPath('data.*.id', [$product->id]);
        $this->putJson("/api/products/{$product->id}/tags", ['ids' => [$second]])->assertOk()->assertJsonPath('data.tags.*.id', [$second]);
        $this->deleteJson("/api/products/{$product->id}/tags/{$second}")->assertNoContent();
        $this->putJson("/api/products/{$product->id}/tags", ['ids' => []])->assertOk()->assertJsonPath('data.tags', []);
        $this->postJson("/api/products/{$product->id}/tags", ['ids' => [999999]])->assertUnprocessable()->assertJsonValidationErrors('ids.0');
        $this->postJson('/api/tags', ['name' => 'Bad', 'color' => '#fff'])->assertUnprocessable();
        $this->deleteJson("/api/tags/{$tag}")->assertNoContent();
        $this->actingAsRole(Role::Support);
        $this->getJson('/api/tags')->assertOk();
        $this->postJson('/api/tags', ['name' => 'Forbidden', 'color' => 'red'])->assertForbidden();
        $this->putJson("/api/products/{$product->id}/tags", ['ids' => []])->assertForbidden();
    }
}
