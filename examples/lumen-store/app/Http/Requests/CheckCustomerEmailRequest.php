<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\Customer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class CheckCustomerEmailRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'email' => ['required', 'email', 'max:255', Rule::unique(Customer::class, 'email')->ignore($this->exceptId())],
            'except' => ['nullable', 'integer'],
        ];
    }

    private function exceptId(): ?int
    {
        $except = filter_var($this->input('except'), FILTER_VALIDATE_INT);

        return $except === false ? null : $except;
    }
}
