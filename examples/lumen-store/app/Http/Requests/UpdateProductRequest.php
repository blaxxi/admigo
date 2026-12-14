<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\Product;
use App\Rules\AllowedProductStatus;
use Illuminate\Foundation\Http\FormRequest;

final class UpdateProductRequest extends FormRequest
{
    public function rules(): array
    {
        $rules = ProductFields::rules(partial: true);
        $rules['status'][] = new AllowedProductStatus($this->product());

        return [
            ...$rules,
            'image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'dimensions:min_width=1,min_height=1', 'max:5120'],
        ];
    }

    public function productAttributes(): array
    {
        return ProductFields::toAttributes($this->validated());
    }

    private function product(): Product
    {
        return $this->route('product');
    }
}
