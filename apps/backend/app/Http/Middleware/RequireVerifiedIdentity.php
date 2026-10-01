<?php

namespace App\Http\Middleware;

use App\Models\KycSubmission;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Money leaves a wallet only for someone whose identity is verified: sending, paying, cashing
 * out, paying bills and funding a card. Adding money, receiving it and moving it between your own
 * balances stay open, so a new account can get started before the check is done.
 */
class RequireVerifiedIdentity
{
    public function handle(Request $request, Closure $next): Response
    {
        // Declining a money request moves nothing.
        if ($request->routeIs('request-money.respond') && $request->input('action') === 'reject') {
            return $next($request);
        }

        $user = $request->user();
        $status = $user ? KycSubmission::effectiveStatusForUser((int) $user->id) : 'not_started';
        // The same reading the app shows: 1 approved, 2 sent and being checked.
        $flag = KycSubmission::appFlag($status);
        if ($flag === 1) {
            return $next($request);
        }

        return response()->json([
            'status' => 'error',
            'reason_code' => 'KYC_REQUIRED',
            'kyc_status' => $status,
            'message' => $flag === 2
                ? 'We’re still checking your ID. You can send and pay as soon as it’s approved.'
                : 'Verify your identity to send and pay. It takes about 2 minutes.',
        ], 403);
    }
}
