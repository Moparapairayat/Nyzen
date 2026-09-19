<?php

namespace App\Services\Ledger;

use LogicException;

/**
 * A journal entry whose debits and credits differ. Always a programming error:
 * money would be created or destroyed.
 */
class UnbalancedEntryException extends LogicException {}
