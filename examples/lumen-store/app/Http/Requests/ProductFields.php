<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\ProductStatus;
use App\Models\Category;
use App\Support\Money;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;

final class ProductFields
{
    public static function rules(bool $partial, string $prefix = ''): array
    {
        $required = $partial ? ['sometimes', 'required'] : ['required'];

        return [
            'name' => [...$required, 'array:en,de,ru'],
            'name.en' => [$partial ? "required_with:{$prefix}name" : 'required', 'string', 'max:120'],
            'name.de' => ['sometimes', 'string', 'max:120'],
            'name.ru' => ['sometimes', 'string', 'max:120'],
            'description' => [...$required, 'array:en,de,ru'],
            'description.en' => [$partial ? "required_with:{$prefix}description" : 'required', 'string', 'max:5000'],
            'description.de' => ['sometimes', 'string', 'max:5000'],
            'description.ru' => ['sometimes', 'string', 'max:5000'],
            'price' => [...$required, 'numeric', 'min:0', 'max:'.Money::maxAmount(), 'decimal:0,2'],
            'status' => [...$required, Rule::enum(ProductStatus::class)],
            'category_id' => [...$required, 'integer', Rule::exists(Category::class, 'id')],
            'rating' => ['sometimes', 'nullable', 'integer', 'between:1,5'],
        ];
    }

    public static function toAttributes(array $validated): array
    {
        $attributes = Arr::only($validated, ['name', 'description', 'status', 'category_id', 'rating']);

        if (array_key_exists('price', $validated)) {
            $attributes['price_cents'] = Money::toCents($validated['price']);
        }

        return $attributes;
    }
}
