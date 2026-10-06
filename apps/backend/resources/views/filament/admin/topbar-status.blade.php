<div class="hidden sm:flex items-center gap-2.5 mr-2 select-none">
    {{-- Environment Badge --}}
    @php
        $env = app()->environment();
        $isProd = app()->isProduction();
    @endphp
    <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border {{ $isProd ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20' }}">
        <span class="w-1.5 h-1.5 rounded-full {{ $isProd ? 'bg-emerald-500' : 'bg-amber-500' }}"></span>
        <span class="uppercase">{{ $env }}</span>
    </div>

    {{-- Realtime Engine Status Pill --}}
    <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700/60 shadow-xs">
        <span class="relative flex h-2 w-2">
            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
        </span>
        <span class="text-[11px] font-mono tracking-tight font-semibold">Engine v2.4</span>
        <span class="text-zinc-400 dark:text-zinc-500">|</span>
        <span class="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">Operational</span>
    </div>
</div>
