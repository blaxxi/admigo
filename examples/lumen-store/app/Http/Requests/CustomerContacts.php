<?php

declare(strict_types=1);

namespace App\Http\Requests;

use Illuminate\Validation\Rule;

final class CustomerContacts
{
    public static function rules(): array
    {
        return [
            'phones' => ['sometimes', 'array', 'list', 'max:5'],
            'phones.*' => ['required', 'array:label,number'],
            'phones.*.label' => ['required', Rule::in(['mobile', 'work', 'home'])],
            'phones.*.number' => ['required', 'string', 'regex:/^\+[1-9][0-9]{1,14}$/', 'distinct:strict'],
            'socials' => ['sometimes', 'array', 'list', 'max:6'],
            'socials.*' => ['required', 'array:network,url'],
            'socials.*.network' => ['required', Rule::in(['x', 'instagram', 'linkedin', 'facebook', 'tiktok', 'youtube', 'github', 'telegram', 'website'])],
            'socials.*.url' => ['required', 'url:http,https', 'max:2048'],
        ];
    }
}
