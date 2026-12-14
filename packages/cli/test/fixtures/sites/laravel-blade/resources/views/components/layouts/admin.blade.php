<!doctype html>
<html lang="en">
<head>
    <title>{{ $title }}</title>
    @vite('resources/css/app.css')
</head>
<body class="bg-paper text-ink">
    <nav>
        @foreach ($links as $link)
            @php $current = request()->routeIs($link['route']); @endphp
            <a href="{{ route($link['route']) }}" @if ($current) aria-current="page" @endif
                class="rounded-md px-3 py-2 {{ $current ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink' }}">
                {{ $link['label'] }}
            </a>
        @endforeach
    </nav>
    {{ $slot }}
</body>
</html>
