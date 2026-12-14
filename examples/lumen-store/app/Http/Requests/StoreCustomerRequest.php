<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\Customer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class StoreCustomerRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            ...CustomerContacts::rules(),
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:255', Rule::unique(Customer::class, 'email')],
            'phone' => ['nullable', 'string', 'max:32'],
        ];
    }
}
