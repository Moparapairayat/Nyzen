<?php

namespace App\Services;

use RuntimeException;

/** A WhatsApp code that didn't go out, and why: not_configured, not_on_whatsapp, busy or unavailable. */
class WhatsAppSendFailed extends RuntimeException
{
    public function __construct(public readonly string $reason)
    {
        parent::__construct('WhatsApp code not sent: '.$reason);
    }
}
