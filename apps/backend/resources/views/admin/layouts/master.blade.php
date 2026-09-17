<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>NyZen Admin - @yield('title', 'Dashboard')</title>
    <link rel="shortcut icon" type="image/png" href="{{ asset('assets/images/logo_icon/favicon.png') }}">

    <link
        href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@300;400;500;600;700;800;900&display=swap"
        rel="stylesheet">

    <script src="{{ asset('assets/admin/js/theme.js') }}"></script>

    <link rel="stylesheet" href="{{ asset('assets/global/css/bootstrap.min.css') }}">
    <link rel="stylesheet" href="{{ asset('assets/global/css/all.min.css') }}">
    <link rel="stylesheet" href="{{ asset('assets/global/css/line-awesome.min.css') }}">
    <link rel="stylesheet" href="{{ asset('assets/global/css/select2.min.css') }}">

    @stack('style-lib')

    <link rel="stylesheet" href="{{ asset('assets/admin/css/main.css') }}">
    <link rel="stylesheet" href="{{ asset('assets/admin/css/custom.css') }}">
    <style>
        .dashboard__sidebar-logo img {
            max-height: 38px;
            width: auto;
        }

        .nav-badge-soon {
            display: inline-flex;
            align-items: center;
            margin-left: 6px;
            font-size: 10px;
            font-weight: 700;
            color: #fff;
            background: #727cf5;
            border-radius: 999px;
            padding: 1px 6px;
            line-height: 1.4;
            letter-spacing: 0.2px;
        }

        .dashboard-nav__link.is-disabled {
            opacity: .65;
        }

        .dashboard-nav__link.is-disabled:hover {
            transform: none;
        }
    </style>
    @stack('style')
</head>

<body>
    <div class="sidebar-overlay"></div>
    @yield('content')

    <script src="{{ asset('assets/global/js/jquery-3.7.1.min.js') }}"></script>
    <script src="{{ asset('assets/global/js/bootstrap.bundle.min.js') }}"></script>
    <script src="{{ asset('assets/global/js/select2.min.js') }}"></script>

    @stack('script-lib')

    <script src="{{ asset('assets/global/js/global.js') }}"></script>
    <script src="{{ asset('assets/admin/js/search.js') }}"></script>
    <script src="{{ asset('assets/admin/js/main.js') }}"></script>
    @stack('script')
    <script>
        (function() {
            window.app_config = {
                empty_image_url: "{{ asset('assets/images/empty_box.png') }}",
                empty_title: "No data found",
                empty_message: "There are no available data to display."
            };
        })();
    </script>
</body>

</html>

