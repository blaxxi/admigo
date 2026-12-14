<?php

declare(strict_types=1);

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

final class NoCommentsTest extends TestCase
{
    private const SCANNED_PATHS = [
        'app',
        'config',
        'routes',
        'database',
        'bootstrap/app.php',
        'bootstrap/providers.php',
        'public',
        'artisan',
        'tests',
        'tooling',
    ];

    public function test_should_have_no_comments_when_scanning_app_code(): void
    {
        $offenders = array_values(array_filter(
            $this->phpFiles(),
            fn (string $file): bool => $this->containsComment($file),
        ));

        $this->assertSame([], $offenders, "Files with comments:\n".implode("\n", $offenders));
    }

    private function containsComment(string $file): bool
    {
        foreach (token_get_all((string) file_get_contents($file)) as $token) {
            if (is_array($token) && in_array($token[0], [T_COMMENT, T_DOC_COMMENT], true)) {
                return true;
            }
        }

        return false;
    }

    private function phpFiles(): array
    {
        $root = dirname(__DIR__, 2);
        $files = [];

        foreach (self::SCANNED_PATHS as $path) {
            $absolute = $root.'/'.$path;

            if (is_file($absolute)) {
                $files[] = $absolute;

                continue;
            }

            if (! is_dir($absolute)) {
                continue;
            }

            $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($absolute, RecursiveDirectoryIterator::SKIP_DOTS));

            foreach ($iterator as $file) {
                if ($file->getExtension() === 'php') {
                    $files[] = $file->getPathname();
                }
            }
        }

        return array_map(fn (string $file): string => substr($file, strlen($root) + 1), $files);
    }
}
