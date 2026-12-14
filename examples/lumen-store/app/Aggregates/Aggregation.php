<?php

declare(strict_types=1);

namespace App\Aggregates;

use App\Support\Money;
use Illuminate\Contracts\Database\Query\Builder;
use Illuminate\Support\Carbon;

final readonly class Aggregation
{
    private const COUNT = 'count';

    private const SEPARATOR = ':';

    private const BUCKETS = ['day', 'week', 'month'];

    public function __construct(
        private array $moneySums = [],
        private array $quantitySums = [],
        private array $groups = [],
        private array $timeGroups = [],
    ) {}

    public function metrics(): array
    {
        return [self::COUNT, ...self::sumMetrics($this->moneySums), ...self::sumMetrics($this->quantitySums)];
    }

    public function groupings(): array
    {
        $buckets = array_merge(...array_map(
            fn (string $field): array => array_map(fn (string $bucket): string => $field.self::SEPARATOR.$bucket, self::BUCKETS),
            array_keys($this->timeGroups),
        ));

        return [...array_keys($this->groups), ...$buckets];
    }

    public function run(Builder $query, string $metric, ?string $groupBy): array
    {
        $expression = $this->expression($metric);

        if ($groupBy === null) {
            $total = $query->selectRaw("{$expression} as aggregate_value")->value('aggregate_value');

            return [['key' => null, 'value' => $this->value($metric, (int) $total)]];
        }

        [$field, $bucket] = array_pad(explode(self::SEPARATOR, $groupBy, 2), 2, null);

        $totals = $bucket === null
            ? $this->totals($query, $this->groups[$field], $expression)
            : $this->folded($this->totals($query, "DATE({$this->timeGroups[$field]})", $expression), $bucket);

        return array_map(
            fn (string $key, int $total): array => ['key' => $key, 'value' => $this->value($metric, $total)],
            array_keys($totals),
            $totals,
        );
    }

    private function expression(string $metric): string
    {
        if ($metric === self::COUNT) {
            return 'COUNT(*)';
        }

        [, $field] = explode(self::SEPARATOR, $metric, 2);

        $column = $this->moneySums[$field] ?? $this->quantitySums[$field];

        return "COALESCE(SUM({$column}), 0)";
    }

    private function value(string $metric, int $total): int|float
    {
        return in_array($metric, self::sumMetrics($this->moneySums), true) ? Money::fromCents($total) : $total;
    }

    private static function sumMetrics(array $sums): array
    {
        return array_map(fn (string $field): string => 'sum'.self::SEPARATOR.$field, array_keys($sums));
    }

    private function totals(Builder $query, string $keyExpression, string $expression): array
    {
        return $query
            ->selectRaw("{$keyExpression} as aggregate_key, {$expression} as aggregate_value")
            ->groupByRaw($keyExpression)
            ->orderByRaw($keyExpression)
            ->get()
            ->mapWithKeys(fn (object $row): array => [(string) $row->aggregate_key => (int) $row->aggregate_value])
            ->all();
    }

    private function folded(array $days, string $bucket): array
    {
        $folded = [];

        foreach ($days as $day => $total) {
            $key = $this->bucketStart(Carbon::parse((string) $day), $bucket);
            $folded[$key] = ($folded[$key] ?? 0) + $total;
        }

        return $folded;
    }

    private function bucketStart(Carbon $day, string $bucket): string
    {
        return match ($bucket) {
            'week' => $day->startOfWeek(Carbon::MONDAY)->toDateString(),
            'month' => $day->startOfMonth()->toDateString(),
            default => $day->toDateString(),
        };
    }
}
