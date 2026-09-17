<div class="mt-3 d-flex justify-content-between align-items-center">
    <div class="text-secondary small">
        Showing {{ $paginator->firstItem() ?? 0 }} - {{ $paginator->lastItem() ?? 0 }} of {{ $paginator->total() }}
    </div>
    <div class="d-flex gap-2">
        @if ($paginator->onFirstPage())
            <button class="btn btn-outline-secondary btn-sm" disabled>Previous</button>
        @else
            <a class="btn btn-outline-secondary btn-sm" href="{{ $paginator->previousPageUrl() }}">Previous</a>
        @endif

        @if ($paginator->hasMorePages())
            <a class="btn btn-outline-secondary btn-sm" href="{{ $paginator->nextPageUrl() }}">Next</a>
        @else
            <button class="btn btn-outline-secondary btn-sm" disabled>Next</button>
        @endif
    </div>
</div>

