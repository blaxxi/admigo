<?php

declare(strict_types=1);

namespace Database\Seeders;

final class CatalogueTranslations
{
    private const TERMS = [
        'desk lamp' => ['Tischleuchte', 'настольная лампа'],
        'floor lamp' => ['Stehleuchte', 'торшер'],
        'linen shade' => ['Leinenschirm', 'льняной абажур'],
        'glass shade' => ['Glasschirm', 'стеклянный плафон'],
        'LED bulb' => ['LED-Lampe', 'светодиодная лампа'],
        'filament bulb' => ['Filamentlampe', 'филаментная лампа'],
        'fabric cable' => ['Textilkabel', 'текстильный кабель'],
        'dimmer' => ['Dimmer', 'диммер'],
        'matte black' => ['mattschwarz', 'матовый чёрный'],
        'smoked oak' => ['Räuchereiche', 'морёный дуб'],
        'opal white' => ['opalweiß', 'опаловый белый'],
        'brass' => ['Messing', 'латунь'],
        'black' => ['schwarz', 'чёрный'],
        'white' => ['weiß', 'белый'],
        'oak' => ['Eiche', 'дуб'],
        'walnut' => ['Nussbaum', 'орех'],
        'chalk' => ['Kreide', 'меловой'],
        'sage' => ['Salbei', 'шалфей'],
        'sand' => ['Sand', 'песочный'],
        'flax' => ['Flachs', 'лён'],
        'charcoal' => ['Anthrazit', 'угольный'],
        'ivory' => ['Elfenbein', 'слоновая кость'],
        'rust' => ['Rost', 'терракотовый'],
        'clear' => ['klar', 'прозрачный'],
        'smoke' => ['Rauchglas', 'дымчатый'],
        'opal' => ['Opal', 'опаловый'],
        'amber' => ['Bernstein', 'янтарный'],
        'frosted' => ['mattiert', 'матовый'],
        'chrome' => ['Chrom', 'хром'],
        'dimmable' => ['dimmbar', 'диммируемая'],
    ];

    private const DETAILS = [
        'Adjustable arm and a weighted base keep the light where you need it.' => ['Verstellbarer Arm und beschwerter Fuß halten das Licht genau dort, wo Sie es brauchen.', 'Регулируемый кронштейн и утяжелённое основание держат свет там, где он нужен.'],
        'A warm, glare-free pool of light for late reading.' => ['Ein warmer, blendfreier Lichtkegel zum Lesen bis spät in die Nacht.', 'Тёплое пятно света без бликов для чтения допоздна.'],
        'Takes a standard E27 bulb; inline switch on the cable.' => ['Für eine Standard-E27-Lampe; Schnurschalter am Kabel.', 'Под стандартную лампу E27; выключатель на проводе.'],
        'Stands 160 cm tall and lights a whole reading corner.' => ['160 cm hoch, beleuchtet eine ganze Leseecke.', 'Высота 160 см, освещает весь уголок для чтения.'],
        'A slim stem with a foot switch and a fabric cable.' => ['Schlanker Schaft mit Fußschalter und Textilkabel.', 'Тонкая стойка с ножным выключателем и текстильным кабелем.'],
        'Throws soft uplight across the ceiling.' => ['Wirft sanftes Licht an die Decke.', 'Мягко освещает потолок отражённым светом.'],
        'Hand-stitched natural linen that diffuses light evenly.' => ['Handgenähtes Naturleinen, das das Licht gleichmäßig streut.', 'Натуральный лён ручной работы равномерно рассеивает свет.'],
        'Fits E27 lamp holders with the included reducer ring.' => ['Passt mit dem beiliegenden Reduzierring auf E27-Fassungen.', 'Подходит к патронам E27 с переходным кольцом из комплекта.'],
        'Washable cover; the frame is powder-coated steel.' => ['Waschbarer Bezug; das Gestell ist aus pulverbeschichtetem Stahl.', 'Чехол можно стирать; каркас из стали с порошковым покрытием.'],
        'Mouth-blown glass with a gentle, even glow.' => ['Mundgeblasenes Glas mit sanftem, gleichmäßigem Schein.', 'Выдувное стекло с мягким ровным свечением.'],
        'Fits standard E27 pendants and wall lights.' => ['Passt auf Standard-E27-Pendel- und Wandleuchten.', 'Подходит к стандартным подвесам и бра E27.'],
        'Each piece varies slightly, as blown glass does.' => ['Jedes Stück ist ein wenig anders, wie es bei mundgeblasenem Glas üblich ist.', 'Каждый плафон немного отличается, как и положено выдувному стеклу.'],
        'Uses up to 85% less energy than a halogen bulb.' => ['Verbraucht bis zu 85 % weniger Energie als eine Halogenlampe.', 'Потребляет до 85 % меньше энергии, чем галогенная лампа.'],
        'Warm white 2700 K with a color rendering index above 90.' => ['Warmweiß mit 2700 K und einem Farbwiedergabeindex über 90.', 'Тёплый белый 2700 K, индекс цветопередачи выше 90.'],
        'Rated for 15,000 hours of use.' => ['Ausgelegt auf 15.000 Betriebsstunden.', 'Рассчитана на 15 000 часов работы.'],
        'Vintage-style filament with a warm 2200 K glow.' => ['Glühfaden im Vintage-Stil mit warmem 2200-K-Licht.', 'Нить накаливания в винтажном стиле, тёплый свет 2200 K.'],
        'Dimmable with most trailing-edge dimmers.' => ['Mit den meisten Phasenabschnittdimmern dimmbar.', 'Диммируется большинством диммеров с отсечкой по заднему фронту.'],
        'Clear glass shows the spiral filament.' => ['Durch das klare Glas ist der spiralförmige Glühfaden sichtbar.', 'Сквозь прозрачное стекло видна спиральная нить.'],
        'Braided textile cable with a grounded core.' => ['Geflochtenes Textilkabel mit Schutzleiter.', 'Плетёный текстильный кабель с заземляющей жилой.'],
        'Comes with a plug and an inline switch.' => ['Mit Stecker und Schnurschalter.', 'В комплекте вилка и выключатель на проводе.'],
        'Rated for 230 V lamps up to 60 W.' => ['Für 230-V-Leuchten bis 60 W.', 'Для светильников 230 В мощностью до 60 Вт.'],
        'Smooth dimming for LED and incandescent bulbs.' => ['Stufenloses Dimmen für LED- und Glühlampen.', 'Плавная регулировка яркости для светодиодных ламп и ламп накаливания.'],
        'Fits standard wall boxes; screws included.' => ['Passt in Standard-Unterputzdosen; Schrauben inklusive.', 'Подходит к стандартным монтажным коробкам; винты в комплекте.'],
        'A quiet dial with a soft-touch finish.' => ['Leiser Drehregler mit Soft-Touch-Oberfläche.', 'Бесшумная ручка с покрытием софт-тач.'],
    ];

    private const MISSING_DE_EVERY = 11;

    private const MISSING_RU_EVERY = 7;

    public static function name(string $name, int $index): array
    {
        return self::localize($name, $index, fn (string $text, int $offset): string => strtr($text, array_map(fn (array $terms): string => $terms[$offset], self::TERMS)));
    }

    public static function description(string $category, int $index): array
    {
        return self::localize((string) Catalogue::description($category, $index), $index, fn (string $text, int $offset): string => self::DETAILS[$text][$offset]);
    }

    private static function localize(string $source, int $index, \Closure $translate): array
    {
        $localized = ['en' => $source];
        foreach (['de' => self::MISSING_DE_EVERY, 'ru' => self::MISSING_RU_EVERY] as $locale => $every) {
            if ($index % $every !== $every - 1) {
                $localized[$locale] = $translate($source, $locale === 'de' ? 0 : 1);
            }
        }

        return $localized;
    }
}
