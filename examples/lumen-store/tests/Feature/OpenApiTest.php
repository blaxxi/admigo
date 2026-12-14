<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Str;
use Tests\Support\MoneyLimits;
use Tests\TestCase;

final class OpenApiTest extends TestCase
{
    use RefreshDatabase;

    private const OPERATION_IDS = [
        'categories.index',
        'categories.show',
        'products.index',
        'products.store',
        'products.show',
        'products.update',
        'products.destroy',
        'products.bulkArchive',
        'products.bulkUpdate',
        'products.bulkDelete',
        'products.aggregate',
        'customers.index',
        'customers.store',
        'customers.show',
        'customers.update',
        'customers.destroy',
        'customers.checkEmail',
        'customers.aggregate',
        'orders.index',
        'orders.show',
        'orders.refund',
        'orders.refundRules',
        'orders.aggregate',
        'me',
        'users.index',
    ];

    private const CENT = 0.01;

    private const MAX_SELECTED_IDS = 100;

    private array $spec;

    protected function setUp(): void
    {
        parent::setUp();

        $this->spec = $this->getJson('/docs/api.json')->assertOk()->json();
    }

    public function test_should_declare_openapi_3_1(): void
    {
        $this->assertStringStartsWith('3.1', $this->spec['openapi']);
    }

    public function test_should_expose_named_operation_ids(): void
    {
        $operationIds = collect($this->spec['paths'])
            ->flatMap(fn (array $path): array => array_column($path, 'operationId'))
            ->all();

        foreach (self::OPERATION_IDS as $operationId) {
            $this->assertContains($operationId, $operationIds);
        }
    }

    public function test_should_type_price_as_number(): void
    {
        $this->assertSame('number', $this->schema('ProductResource')['properties']['price']['type']);
    }

    public function test_should_describe_product_status_as_enum(): void
    {
        $status = $this->resolve($this->schema('ProductResource')['properties']['status']);

        $this->assertSame(['draft', 'active', 'archived'], $status['enum']);
    }

    public function test_should_describe_product_meta_as_read_only(): void
    {
        $meta = $this->schema('ProductResource')['properties']['meta'];

        $this->assertTrue($meta['readOnly']);
        $this->assertNotContains('meta', $this->schema('ProductResource')['required']);
    }

    public function test_should_describe_product_sales_as_read_only_totals_of_live_orders(): void
    {
        $properties = $this->schema('ProductResource')['properties'];

        $this->assertSame('integer', $properties['units_sold']['type']);
        $this->assertSame('number', $properties['revenue']['type']);

        foreach (['units_sold', 'revenue'] as $field) {
            $this->assertTrue($properties[$field]['readOnly']);
            $this->assertStringContainsString('cancelled and refunded orders', $properties[$field]['description']);
        }
    }

    public function test_should_describe_image_as_binary_in_multipart_body(): void
    {
        $body = $this->operation('/products', 'post')['requestBody']['content'];

        $this->assertArrayHasKey('multipart/form-data', $body);
        $image = $this->resolve($body['multipart/form-data']['schema'])['properties']['image'];
        $this->assertSame('binary', $image['format']);
    }

    public function test_should_describe_payment_as_nullable_discriminated_union(): void
    {
        $payment = $this->schema('OrderResource')['properties']['payment'];
        $variants = Arr::pluck($payment['anyOf'], '$ref');

        $this->assertContains(['type' => 'null'], $payment['anyOf']);
        $this->assertContains('#/components/schemas/Payment', $variants);

        $union = $this->schema('Payment');
        $this->assertSame('method', $union['discriminator']['propertyName']);
        $this->assertSame(
            ['card' => '#/components/schemas/CardPayment', 'invoice' => '#/components/schemas/InvoicePayment'],
            $union['discriminator']['mapping'],
        );
        $this->assertSame(array_values($union['discriminator']['mapping']), Arr::pluck($union['oneOf'], '$ref'));
        $this->assertSame(['card'], $this->schema('CardPayment')['properties']['method']['enum']);
        $this->assertSame('date', $this->schema('InvoicePayment')['properties']['due_on']['format']);
    }

    public function test_should_type_bulk_responses(): void
    {
        $result = [
            'type' => 'object',
            'properties' => [
                'succeeded' => ['type' => 'array', 'items' => ['type' => 'integer']],
                'failed' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'id' => ['type' => 'integer'],
                            'message' => ['type' => 'string'],
                            'status' => ['type' => 'integer'],
                        ],
                        'required' => ['id', 'message', 'status'],
                    ],
                ],
            ],
            'required' => ['succeeded', 'failed'],
        ];

        $this->assertEquals($result, $this->responseSchema('/products/bulk-update', 'post', 200));
        $this->assertEquals($result, $this->responseSchema('/products/bulk-delete', 'post', 200));
        $this->assertSame(['type' => 'integer'], $this->responseSchema('/products/bulk-archive', 'post', 200)['properties']['archived']);
    }

    public function test_should_format_dates_and_timestamps(): void
    {
        foreach (['ProductResource', 'CustomerResource', 'OrderResource', 'RefundResource'] as $resource) {
            $this->assertSame('date-time', $this->schema($resource)['properties']['created_at']['format'], $resource);
        }

        $this->assertSame('date-time', $this->schema('OrderResource')['properties']['updated_at']['format']);
        $this->assertSame('date', $this->schema('OrderResource')['properties']['placed_on']['format']);
    }

    public function test_should_expose_refund_history_on_orders(): void
    {
        $refunds = $this->schema('OrderResource')['properties']['refunds'];

        $this->assertSame('array', $refunds['type']);
        $this->assertSame('#/components/schemas/RefundResource', $refunds['items']['$ref']);
        $this->assertSame('number', $this->schema('RefundResource')['properties']['amount']['type']);
    }

    public function test_should_expose_order_lines_on_orders(): void
    {
        $lines = $this->schema('OrderResource')['properties']['lines'];
        $line = $this->schema('OrderLineResource')['properties'];

        $this->assertSame('#/components/schemas/OrderLineResource', $lines['items']['$ref']);
        $this->assertSame('integer', $line['product_id']['type']);
        $this->assertSame('integer', $line['quantity']['type']);
        $this->assertSame('number', $line['unit_price']['type']);
    }

    public function test_should_document_created_and_conflict_statuses(): void
    {
        foreach (['/products', '/customers'] as $path) {
            $this->assertArrayHasKey('201', $this->operation($path, 'post')['responses'], $path);
            $this->assertArrayNotHasKey('200', $this->operation($path, 'post')['responses'], $path);
        }

        foreach (['/products/{product}', '/customers/{customer}'] as $path) {
            $conflict = $this->operation($path, 'delete')['responses']['409'];
            $this->assertSame('string', $conflict['content']['application/json']['schema']['properties']['message']['type'], $path);
        }
    }

    public function test_should_accept_json_and_multipart_when_writing_products(): void
    {
        foreach ([['/products', 'post'], ['/products/{product}', 'put']] as [$path, $method]) {
            $content = $this->operation($path, $method)['requestBody']['content'];

            $this->assertEqualsCanonicalizing(['application/json', 'multipart/form-data'], array_keys($content));
            $json = $this->resolve($content['application/json']['schema']);
            $this->assertArrayNotHasKey('image', $json['properties']);
            $this->assertArrayHasKey('price', $json['properties']);
        }

        $this->assertSame(['application/json'], array_keys($this->operation('/customers/{customer}', 'put')['requestBody']['content']));
        $this->assertStringContainsString(
            'Send as POST with _method=PUT; PHP does not parse multipart PUT bodies.',
            $this->operation('/products/{product}', 'put')['requestBody']['description'],
        );
    }

    public function test_should_limit_page_size_and_sort_fields(): void
    {
        $parameters = collect($this->operation('/products', 'get')['parameters'])->keyBy('name');

        $this->assertSame(100, $parameters['per_page']['schema']['maximum']);
        $this->assertStringContainsString('Larger values are clamped to 100.', $parameters['per_page']['description']);

        $pattern = '/'.$parameters['sort']['schema']['pattern'].'/';
        $this->assertMatchesRegularExpression($pattern, '-price,name');
        $this->assertMatchesRegularExpression($pattern, 'created_at');
        $this->assertMatchesRegularExpression($pattern, '-revenue,units_sold');
        $this->assertDoesNotMatchRegularExpression($pattern, 'price_cents');
        $this->assertDoesNotMatchRegularExpression($pattern, 'price,');
    }

    public function test_should_declare_aggregate_metrics_and_groupings_as_enums(): void
    {
        $orders = collect($this->operation('/orders/aggregate', 'get')['parameters'])->keyBy('name');
        $products = collect($this->operation('/products/aggregate', 'get')['parameters'])->keyBy('name');

        $this->assertSame(['count', 'sum:total', 'sum:refunded'], $orders['metric']['schema']['enum']);
        $this->assertSame(
            ['status', 'customer_id', 'placed_on:day', 'placed_on:week', 'placed_on:month'],
            $orders['groupBy']['schema']['enum'],
        );
        $this->assertTrue($orders['metric']['required']);
        $this->assertSame(['count', 'sum:revenue', 'sum:units_sold'], $products['metric']['schema']['enum']);
        $this->assertSame(['status', 'category_id'], $products['groupBy']['schema']['enum']);
        $customers = collect($this->operation('/customers/aggregate', 'get')['parameters'])->keyBy('name');
        $this->assertSame(['created_at:day', 'created_at:week', 'created_at:month'], $customers['groupBy']['schema']['enum']);
    }

    public function test_should_type_aggregate_buckets(): void
    {
        $bucket = $this->responseSchema('/orders/aggregate', 'get', 200)['properties']['data']['items'];

        $this->assertSame(['key', 'value'], $bucket['required']);
        $this->assertSame('number', $bucket['properties']['value']['type']);
    }

    public function test_should_bound_product_price_when_writing_products(): void
    {
        $prices = [
            $this->schema('StoreProductRequest')['properties']['price'],
            $this->schema('UpdateProductRequest')['properties']['price'],
            $this->resolve($this->operation('/products', 'post')['requestBody']['content']['application/json']['schema'])['properties']['price'],
            $this->schema('BulkUpdateProductsRequest')['properties']['data']['properties']['price'],
        ];

        foreach ($prices as $price) {
            $this->assertEquals(
                ['type' => 'number', 'minimum' => 0, 'maximum' => MoneyLimits::MAX_AMOUNT, 'multipleOf' => self::CENT],
                $price,
            );
        }
    }

    public function test_should_bound_refund_amount_above_zero(): void
    {
        $this->assertEquals(
            ['type' => 'number', 'exclusiveMinimum' => 0, 'maximum' => MoneyLimits::MAX_AMOUNT, 'multipleOf' => self::CENT],
            $this->schema('RefundOrderRequest')['properties']['amount'],
        );
    }

    public function test_should_describe_selection_as_ids_or_filter(): void
    {
        foreach (['BulkUpdateProductsRequest', 'BulkDeleteProductsRequest'] as $request) {
            [$byIds, $byFilter] = $this->schema($request)['properties']['selection']['oneOf'];

            $this->assertSame(['ids'], $byIds['required'], $request);
            $this->assertSame(['ids'], array_keys($byIds['properties']), $request);
            $this->assertSame(['filter'], $byFilter['required'], $request);
            $this->assertSame(['filter', 'except'], array_keys($byFilter['properties']), $request);
            $this->assertSame(self::MAX_SELECTED_IDS, $byIds['properties']['ids']['maxItems'], $request);
            $this->assertSame(self::MAX_SELECTED_IDS, $byFilter['properties']['except']['maxItems'], $request);
        }
    }

    public function test_should_require_at_least_one_field_when_bulk_updating(): void
    {
        $this->assertSame(1, $this->schema('BulkUpdateProductsRequest')['properties']['data']['minProperties']);
    }

    public function test_should_accept_only_images_when_uploading_product_image(): void
    {
        foreach (['StoreProductRequest', 'UpdateProductRequest'] as $request) {
            $this->assertSame('image/*', $this->schema($request)['properties']['image']['contentMediaType'], $request);
        }
    }

    public function test_should_declare_sanctum_cookie_security(): void
    {
        $scheme = $this->spec['components']['securitySchemes']['sanctum'];

        $this->assertSame(['type' => 'apiKey', 'in' => 'cookie', 'name' => 'lumen_session'], Arr::only($scheme, ['type', 'in', 'name']));
        $this->assertSame([['sanctum' => []]], $this->spec['security']);
    }

    public function test_should_document_me_with_typed_role_and_permissions(): void
    {
        $this->assertSame('me', $this->operation('/me', 'get')['operationId']);

        $user = $this->resolve($this->responseSchema('/me', 'get', 200)['properties']['data']);

        $this->assertSame('array', $user['properties']['permissions']['type']);
        $this->assertSame('string', $user['properties']['permissions']['items']['type']);
        $this->assertSame(['admin', 'manager', 'support'], $this->resolve($user['properties']['role'])['enum']);
        $this->assertEqualsCanonicalizing(['id', 'name', 'email', 'role', 'permissions'], $user['required']);
    }

    public function test_should_document_forbidden_response_when_listing_users(): void
    {
        $this->assertArrayHasKey('403', $this->operation('/users', 'get')['responses']);
    }

    private function operation(string $path, string $method): array
    {
        return $this->spec['paths'][$path][$method];
    }

    private function responseSchema(string $path, string $method, int $status): array
    {
        return $this->resolve($this->operation($path, $method)['responses'][(string) $status]['content']['application/json']['schema']);
    }

    public function test_should_describe_locales_contacts_gallery_and_tags(): void
    {
        foreach (['name', 'description'] as $field) {
            $property = $this->schema('ProductResource')['properties'][$field];
            $this->assertSame('object', $property['type']);
            $this->assertTrue($property['x-translatable']);
            $this->assertSame(['en'], $property['required']);
            $this->assertSame(['en', 'de', 'ru'], array_keys($property['properties']));
            $request = $this->schema('StoreProductRequest')['properties'][$field];
            $this->assertTrue($request['x-translatable']);
        }
        $customer = $this->schema('CustomerResource')['properties'];
        $this->assertSame(5, $customer['phones']['maxItems']);
        $this->assertSame(['mobile', 'work', 'home'], $customer['phones']['items']['properties']['label']['enum']);
        $this->assertSame(6, $customer['socials']['maxItems']);
        $product = $this->schema('ProductResource')['properties'];
        $this->assertSame('#/components/schemas/ProductImageResource', $product['images']['items']['$ref']);
        $this->assertSame('#/components/schemas/ProductTagResource', $product['tags']['items']['$ref']);
        $this->assertSame('integer', $this->schema('ProductTagResource')['properties']['id']['type']);
        $upload = $this->operation('/products/{product}/images', 'post')['requestBody']['content'];
        $this->assertSame(['multipart/form-data'], array_keys($upload));
        $image = $this->resolve($upload['multipart/form-data']['schema'])['properties']['image'];
        $this->assertSame('binary', $image['format']);
        $this->assertSame(5242880, $image['maxLength']);
        $this->assertSame(['image/jpeg', 'image/png', 'image/webp'], $image['x-accepted-mime-types']);
    }

    public function test_should_describe_job_and_secret_envelopes_and_headers(): void
    {
        $accepted = $this->operation('/products/reindex', 'post')['responses']['202'];
        $this->assertSame('uri', $accepted['headers']['Location']['schema']['format']);
        $body = $this->resolve($accepted['content']['application/json']['schema']);
        $this->assertSame('#/components/schemas/JobOperationResource', $body['properties']['job']['$ref']);
        $job = $this->schema('JobOperationResource')['properties'];
        $this->assertSame(['queued', 'running', 'succeeded', 'failed'], $this->resolve($job['status'])['enum']);
        $this->assertSame(0, $job['progress']['minimum']);
        $this->assertSame(100, $job['progress']['maximum']);
        $created = $this->operation('/api-keys', 'post')['responses']['201'];
        $this->assertSame('(^|,\\s*)no-store(\\s*,|$)', $created['headers']['Cache-Control']['schema']['pattern']);
        $key = $this->resolve($created['content']['application/json']['schema']);
        $this->assertSame('string', $key['properties']['token']['type']);
        $this->assertSame(['id', 'name', 'last4', 'created_at'], array_keys($this->schema('ApiKeyResource')['properties']));
        $transition = $this->responseSchema('/orders/{order}', 'patch', 422);
        $this->assertArrayHasKey('code', $transition['properties']);
    }

    private function schema(string $name): array
    {
        return $this->spec['components']['schemas'][$name];
    }

    private function resolve(array $schema): array
    {
        if (! isset($schema['$ref'])) {
            return $schema;
        }

        return $this->schema(Str::afterLast($schema['$ref'], '/'));
    }
}
