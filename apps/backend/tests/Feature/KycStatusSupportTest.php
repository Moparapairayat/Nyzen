<?php

namespace Tests\Feature;

use App\Support\KycReasonMapper;
use App\Support\KycStatusStateMachine;
use Tests\TestCase;

class KycStatusSupportTest extends TestCase
{
    public function test_status_state_machine_normalizes_and_checks_transitions(): void
    {
        $this->assertSame('not_started', KycStatusStateMachine::normalize(''));
        $this->assertSame('session_created', KycStatusStateMachine::normalize('created'));
        $this->assertSame('in_review', KycStatusStateMachine::normalize('manual review'));
        $this->assertSame('approved', KycStatusStateMachine::normalize('VERIFIED'));

        $this->assertTrue(KycStatusStateMachine::canTransition('rejected', 'session_created'));
        $this->assertTrue(KycStatusStateMachine::canTransition('session_created', 'in_review'));
        $this->assertFalse(KycStatusStateMachine::canTransition('approved', 'in_review'));
    }

    public function test_reason_mapper_returns_code_copy_and_tips(): void
    {
        $faceMismatch = KycReasonMapper::map(
            providerReason: 'Face mismatch with provided document',
            providerDecision: 'rejected',
            providerStatus: 'failed',
        );

        $this->assertSame('face_mismatch', $faceMismatch['code']);
        $this->assertNotEmpty($faceMismatch['en']);
        $this->assertNotEmpty($faceMismatch['bn']);
        $this->assertIsArray($faceMismatch['tips']);

        $fallback = KycReasonMapper::map(
            providerReason: 'unexpected provider reason',
            providerDecision: 'rejected',
            providerStatus: 'failed',
        );

        $this->assertSame('generic_rejected', $fallback['code']);
        $this->assertNotEmpty($fallback['en']);
        $this->assertNotEmpty($fallback['bn']);
    }
}
