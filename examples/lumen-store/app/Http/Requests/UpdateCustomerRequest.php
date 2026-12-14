<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\Customer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class UpdateCustomerRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            ...CustomerContacts::rules(),
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'email' => ['sometimes', 'required', 'email', 'max:255', Rule::unique(Customer::class, 'email')->ignore($this->route('customer'))],
            'phone' => ['sometimes', 'nullable', 'string', 'max:32'],
        ];
    }
}
