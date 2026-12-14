<?php

declare(strict_types=1);

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class OrderProductImagesRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'ids' => ['present', 'array', 'list', 'max:100'],
            'ids.*' => ['required', 'integer', 'distinct', Rule::exists('product_images', 'id')->where('product_id', $this->route('product')->id)],
        ];
    }
}
