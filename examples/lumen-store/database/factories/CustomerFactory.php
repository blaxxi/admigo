<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\Customer;
use Faker\Factory as Faker;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

final class CustomerFactory extends Factory
{
    private const MOBILE_PREFIXES = [
        'en_US' => ['+1212', '+1415', '+1617', '+1646', '+1512'],
        'en_GB' => ['+447'],
        'de_DE' => ['+49151', '+49160', '+49176'],
        'fr_FR' => ['+336', '+337'],
        'pt_BR' => ['+55119', '+55219'],
        'es_ES' => ['+346'],
        'it_IT' => ['+393'],
        'nl_NL' => ['+316'],
        'sv_SE' => ['+467'],
        'ru_RU' => ['+79'],
    ];

    private const E164_DIGITS = [
        '+1' => 11, '+44' => 12, '+49' => 13, '+33' => 11, '+55' => 13, '+34' => 11, '+39' => 12, '+31' => 11, '+46' => 11, '+7' => 11,
    ];

    private const LOCALES = ['en_US', 'en_US', 'en_GB', 'de_DE', 'fr_FR', 'pt_BR', 'es_ES', 'it_IT', 'nl_NL', 'sv_SE', 'ru_RU'];

    private const DOMAINS = ['example.com', 'example.org', 'example.net'];

    private const GENDERS = ['male', 'female'];

    private const PHONE_PERCENT = 0.6;

    protected $model = Customer::class;

    public function definition(): array
    {
        $locale = fake()->randomElement(self::LOCALES);
        $person = Faker::create($locale);
        $person->seed(fake()->randomNumber(9));
        $gender = fake()->randomElement(self::GENDERS);
        $first = $person->firstName($gender);
        $last = $person->lastName($gender);

        return [
            'name' => "{$first} {$last}",
            'email' => fake()->unique()->passthrough(Str::slug("{$first} {$last}", '.').'@'.fake()->randomElement(self::DOMAINS)),
            'phone' => fake()->boolean((int) (self::PHONE_PERCENT * 100)) ? self::mobile($locale) : null,
        ];
    }

    private static function mobile(string $locale): string
    {
        $prefix = fake()->randomElement(self::MOBILE_PREFIXES[$locale]);
        $country = collect(self::E164_DIGITS)->keys()->first(fn (string $code): bool => str_starts_with($prefix, $code));

        return $prefix.fake()->numerify(str_repeat('#', self::E164_DIGITS[$country] - strlen($prefix) + 1));
    }
}
