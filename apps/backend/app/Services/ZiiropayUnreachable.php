<?php

namespace App\Services;

use RuntimeException;

/** ZiiroPay gave no usable answer: whether it acted on the call is not known. */
class ZiiropayUnreachable extends RuntimeException {}
