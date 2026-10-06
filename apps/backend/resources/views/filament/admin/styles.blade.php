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

    /* Sleek Topbar Glassmorphism */
    .fi-topbar {
        backdrop-filter: blur(12px) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        background-color: rgba(255, 255, 255, 0.85) !important;
        border-bottom: 1px solid rgba(228, 228, 231, 0.8) !important;
    }
    .dark .fi-topbar {
        background-color: rgba(18, 18, 21, 0.85) !important;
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

    /* Navigation item active state polish */
    .fi-sidebar-item-active .fi-sidebar-item-button {
        background-color: rgba(0, 122, 108, 0.08) !important;
        border-left: 3px solid #007A6C !important;
        border-top-left-radius: 2px !important;
        border-bottom-left-radius: 2px !important;
    }
    .dark .fi-sidebar-item-active .fi-sidebar-item-button {
        background-color: rgba(0, 210, 180, 0.08) !important;
        border-left: 3px solid #00D2B4 !important;
    }

    /* Badge glowing animations */
    .fi-badge {
        font-weight: 600 !important;
        letter-spacing: 0.02em;
    }
</style>
