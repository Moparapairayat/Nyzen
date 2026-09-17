<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Country;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CountryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $includeInactive = $request->boolean('include_inactive', false);

        $countries = Country::query()
            ->when(! $includeInactive, fn ($query) => $query->where('is_active', true))
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get([
                'id',
                'name',
                'code',
                'dial_code',
                'mobile_number_digit',
            ]);

        $selected = strtoupper((string) $request->query('selected_country_code', 'BD'));
        if ($selected === '' || strlen($selected) !== 2) {
            $selected = 'BD';
        }

        return response()->json([
            'countries' => $countries,
            'selected_country_code' => $selected,
        ]);
    }
}
