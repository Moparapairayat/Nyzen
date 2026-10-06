<style>
    /* NyZen FinTech Next-Gen Admin Styling */
    :root {
        --font-tabular: tabular-nums;
    }

    /* Tabular numeric alignment for all financial amounts and balances */
    .fi-wi-stats-overview-stat-value,
    .fi-ta-text,
    .fi-in-text,
    [data-slot="stat-value"] {
        font-variant-numeric: tabular-nums !important;
        letter-spacing: -0.01em;
    }

    /* Subtle hairline borders & elevated cards */
    .fi-section,
    .fi-wi-stats-overview-stat,
    .fi-ta-ctn {
        border-color: rgba(228, 228, 231, 0.8) !important;
        transition: all 0.2s ease-in-out;
    }
    .dark .fi-section,
    .dark .fi-wi-stats-overview-stat,
    .dark .fi-ta-ctn {
        border-color: rgba(39, 39, 42, 0.75) !important;
    }

    /* Elevated hover effect for dashboard stat cards */
    .fi-wi-stats-overview-stat:hover {
        transform: translateY(-1px);
        box-shadow: 0 4px 12px -2px rgba(0, 122, 108, 0.08), 0 2px 6px -2px rgba(0, 0, 0, 0.04);
    }
    .dark .fi-wi-stats-overview-stat:hover {
        box-shadow: 0 4px 12px -2px rgba(0, 210, 180, 0.08), 0 2px 6px -2px rgba(0, 0, 0, 0.4);
    }

    /* Clean Topbar */
    .fi-topbar {
        border-bottom: 1px solid rgba(228, 228, 231, 0.8) !important;
    }
    .dark .fi-topbar {
        border-bottom: 1px solid rgba(39, 39, 42, 0.8) !important;
    }

    /* Sleek Modern Scrollbars */
    ::-webkit-scrollbar {
        width: 6px;
        height: 6px;
    }
    ::-webkit-scrollbar-track {
        background: transparent;
    }
    ::-webkit-scrollbar-thumb {
        background: rgba(161, 161, 170, 0.4);
        border-radius: 9999px;
    }
    ::-webkit-scrollbar-thumb:hover {
        background: rgba(113, 113, 122, 0.7);
    }
    .dark ::-webkit-scrollbar-thumb {
        background: rgba(82, 82, 91, 0.4);
    }
    .dark ::-webkit-scrollbar-thumb:hover {
        background: rgba(113, 113, 122, 0.7);
    }

    /* Clean navigation item active state */
    .fi-sidebar-item-active .fi-sidebar-item-button {
        background-color: rgba(0, 122, 108, 0.08) !important;
    }
    .dark .fi-sidebar-item-active .fi-sidebar-item-button {
        background-color: rgba(0, 210, 180, 0.1) !important;
    }

    /* Badge typography */
    .fi-badge {
        font-weight: 600 !important;
        letter-spacing: 0.02em;
    }

    /* Header logo perfect single horizontal row */
    .fi-logo,
    .fi-sidebar-header-logo-ctn,
    .fi-sidebar-header-logo-ctn a {
        display: flex !important;
        flex-direction: row !important;
        align-items: center !important;
        flex-wrap: nowrap !important;
        white-space: nowrap !important;
    }
</style>
