<?php

declare(strict_types=1);

namespace Database\Seeders;

final class Catalogue
{
    public const TREE = [
        'Lighting' => [
            'Desk lamps' => [
                'kind' => 'desk lamp',
                'details' => ['Adjustable arm and a weighted base keep the light where you need it.', 'A warm, glare-free pool of light for late reading.', 'Takes a standard E27 bulb; inline switch on the cable.'],
                'names' => ['Halo', 'Pivot', 'Atlas', 'Nook', 'Arden', 'Lumo', 'Tilt', 'Brio', 'Ostra', 'Vela'],
                'variants' => ['brass', 'matte black', 'oak', 'opal white', 'sage'],
                'cents' => [4900, 18900],
            ],
            'Floor lamps' => [
                'kind' => 'floor lamp',
                'details' => ['Stands 160 cm tall and lights a whole reading corner.', 'A slim stem with a foot switch and a fabric cable.', 'Throws soft uplight across the ceiling.'],
                'names' => ['Arc', 'Column', 'Heron', 'Tripod', 'Lune', 'Reed', 'Mast', 'Orbit'],
                'variants' => ['brass', 'black', 'walnut', 'chalk', 'smoked oak'],
                'cents' => [12900, 54900],
            ],
        ],
        'Shades' => [
            'Linen' => [
                'kind' => 'linen shade',
                'details' => ['Hand-stitched natural linen that diffuses light evenly.', 'Fits E27 lamp holders with the included reducer ring.', 'Washable cover; the frame is powder-coated steel.'],
                'names' => ['Drum', 'Empire', 'Bell', 'Coolie', 'Pleat', 'Oval'],
                'variants' => ['sand', 'flax', 'charcoal', 'ivory', 'rust'],
                'cents' => [2400, 8900],
            ],
            'Glass' => [
                'kind' => 'glass shade',
                'details' => ['Mouth-blown glass with a gentle, even glow.', 'Fits standard E27 pendants and wall lights.', 'Each piece varies slightly, as blown glass does.'],
                'names' => ['Globe', 'Dome', 'Cloche', 'Ribbed', 'Bubble', 'Tulip'],
                'variants' => ['clear', 'smoke', 'opal', 'amber', 'frosted'],
                'cents' => [3900, 12900],
            ],
        ],
        'Bulbs' => [
            'LED' => [
                'kind' => 'LED bulb',
                'details' => ['Uses up to 85% less energy than a halogen bulb.', 'Warm white 2700 K with a color rendering index above 90.', 'Rated for 15,000 hours of use.'],
                'names' => ['Classic A60', 'Globe G95', 'Candle C35', 'Tube T30', 'Spot GU10', 'Mini G45'],
                'variants' => ['E27 4W', 'E27 8W', 'E14 4W', 'E14 6W', 'dimmable 6W'],
                'cents' => [490, 2490],
            ],
            'Filament' => [
                'kind' => 'filament bulb',
                'details' => ['Vintage-style filament with a warm 2200 K glow.', 'Dimmable with most trailing-edge dimmers.', 'Clear glass shows the spiral filament.'],
                'names' => ['Edison ST64', 'Globe G125', 'Tube T45', 'Squirrel cage', 'Teardrop', 'Spiral'],
                'variants' => ['E27 4W', 'E27 6W', 'amber 4W', 'smoke 4W'],
                'cents' => [790, 2990],
            ],
        ],
        'Accessories' => [
            'Cables' => [
                'kind' => 'fabric cable',
                'details' => ['Braided textile cable with a grounded core.', 'Comes with a plug and an inline switch.', 'Rated for 230 V lamps up to 60 W.'],
                'names' => ['Braided', 'Twisted', 'Coiled', 'Flat'],
                'variants' => ['1 m', '2 m', '3 m', '5 m', '10 m'],
                'cents' => [890, 3490],
            ],
            'Dimmers' => [
                'kind' => 'dimmer',
                'details' => ['Smooth dimming for LED and incandescent bulbs.', 'Fits standard wall boxes; screws included.', 'A quiet dial with a soft-touch finish.'],
                'names' => ['Inline', 'Rotary', 'Touch', 'Smart'],
                'variants' => ['black', 'white', 'brass', 'chrome'],
                'cents' => [1490, 6990],
            ],
        ],
    ];

    public const PRICE_ENDINGS = [0, 50, 90, 99];

    public const TONES = [
        'brass' => '#b8893b',
        'matte black' => '#2b2b2e',
        'black' => '#2b2b2e',
        'oak' => '#b98a5a',
        'smoked oak' => '#7b5e48',
        'walnut' => '#6b4a33',
        'opal white' => '#ece8df',
        'opal' => '#ece8df',
        'white' => '#ece8df',
        'chalk' => '#e4e0d6',
        'ivory' => '#e9e1cc',
        'sage' => '#9bae8f',
        'sand' => '#d6c29a',
        'flax' => '#c9b68b',
        'charcoal' => '#4a4a4f',
        'rust' => '#a5532f',
        'clear' => '#d5e3ea',
        'frosted' => '#e1e7ea',
        'smoke' => '#7c8088',
        'amber' => '#d9962e',
        'chrome' => '#b9bec5',
    ];

    public const NAME_TONES = [
        'Braided' => '#a5532f',
        'Twisted' => '#2b2b2e',
        'Coiled' => '#9bae8f',
        'Flat' => '#d6c29a',
    ];

    public const BULB_TONE = '#f0dca4';

    public static function image(string $category, string $product): ?array
    {
        foreach (self::TREE as $children) {
            if (! isset($children[$category])) {
                continue;
            }
            $line = $children[$category];
            [$name, $variant] = array_pad(explode(', ', $product, 2), 2, '');
            if (! in_array($variant, $line['variants'], true)) {
                return null;
            }
            $kind = str_replace(' ', '-', strtolower($line['kind']));
            $tone = self::toneFor($variant, explode(' ', $name)[0]);

            return [
                'kind' => $kind,
                'tone' => $tone,
                'file' => $kind.'-'.ltrim($tone, '#').'.svg',
            ];
        }

        return null;
    }

    private static function toneFor(string $variant, string $firstName): string
    {
        $words = explode(' ', $variant);
        foreach ([$variant, $words[0]] as $candidate) {
            if (isset(self::TONES[$candidate])) {
                return self::TONES[$candidate];
            }
        }

        return self::NAME_TONES[$firstName] ?? self::BULB_TONE;
    }

    public static function products(string $category): array
    {
        foreach (self::TREE as $children) {
            if (isset($children[$category])) {
                $line = $children[$category];

                return array_merge(...array_map(
                    fn (string $name): array => array_map(
                        fn (string $variant): string => "{$name} {$line['kind']}, {$variant}",
                        $line['variants'],
                    ),
                    $line['names'],
                ));
            }
        }

        return [];
    }

    public static function description(string $category, int $pick): ?string
    {
        foreach (self::TREE as $children) {
            if (isset($children[$category])) {
                $details = $children[$category]['details'];

                return $details[$pick % count($details)];
            }
        }

        return null;
    }

    public static function cents(string $category): array
    {
        foreach (self::TREE as $children) {
            if (isset($children[$category])) {
                return $children[$category]['cents'];
            }
        }

        return [0, 0];
    }
}
