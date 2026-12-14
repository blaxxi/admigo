<?php

declare(strict_types=1);

const COMMENT_TOKENS = [T_COMMENT, T_DOC_COMMENT];

function stripComments(string $source): string
{
    $tokens = token_get_all($source);
    $output = '';

    foreach (array_keys($tokens) as $index) {
        $token = $tokens[$index];

        if (! is_array($token)) {
            $output .= $token;

            continue;
        }

        if (! in_array($token[0], COMMENT_TOKENS, true)) {
            $output .= $token[1];

            continue;
        }

        $output = rtrim($output, " \t");

        if (isLineBreakToken($tokens[$index + 1] ?? null) && endsWithLineBreakOrEmpty($output)) {
            $tokens[$index + 1][1] = preg_replace('/^[ \t]*\r?\n/', '', $tokens[$index + 1][1]);
        }
    }

    return $output;
}

function isLineBreakToken(array|string|null $token): bool
{
    return is_array($token)
        && $token[0] === T_WHITESPACE
        && preg_match('/^[ \t]*\r?\n/', $token[1]) === 1;
}

function endsWithLineBreakOrEmpty(string $output): bool
{
    return $output === '' || str_ends_with($output, "\n");
}

function phpFilesIn(string $directory): iterable
{
    $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS));

    foreach ($files as $file) {
        if ($file->getExtension() === 'php') {
            yield $file->getPathname();
        }
    }
}

if ($argc < 2) {
    fwrite(STDERR, "Usage: php strip-comments.php <directory|file>...\n");
    exit(1);
}

foreach (array_slice($argv, 1) as $path) {
    $files = is_dir($path) ? phpFilesIn($path) : [$path];

    foreach ($files as $file) {
        file_put_contents($file, stripComments((string) file_get_contents($file)));
    }
}
