<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\TagColor;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class UpdateTagRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:60', Rule::unique('tags', 'name')->ignore($this->route('tag'))],
            'color' => ['sometimes',  'required', Rule::enum(TagColor::class)],
        ];
    }
}
