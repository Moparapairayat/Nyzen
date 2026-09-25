import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  makeMockReference,
  nowIso,
  ok,
  pushTx,
  setWalletBalance,
  walletBalance,
} from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.education.create) {
    return ok({
      institutions: [
        {
          id: 'du',
          code: 'DU',
          name: 'University of Dhaka',
          location: 'Dhaka',
          color: '#1D4ED8',
          account_label: 'Student ID',
          account_placeholder: 'Enter student ID',
          field_hint: 'Use the official student ID.',
          min_amount: 500,
          max_amount: 150000,
          fee_bdt: 15,
          settlement_eta: 'Processing within 2 hours',
          supports_student_name: true,
          supports_program: true,
          supports_academic_session: true,
          fee_types: ['Tuition', 'Semester Fee', 'Hall Fee', 'Exam Fee'],
        },
      ],
      recent_payments: [],
      payout_currency: 'BDT',
      source: { wallet: { available_balance: walletBalance(), currency: 'USD' } },
      active_currency: 'USD',
    });
  }
  if (path === UI_ROUTES.education.preview) {
    const payoutAmount = Number(params.amount ?? 0);
    const fee = 15;
    return ok({
      institution: {
        id: String(params.institution_id ?? 'du'),
        name: String(params.institution_name ?? 'University of Dhaka'),
      },
      student: {
        student_id: String(params.student_id ?? ''),
        student_name: params.student_name,
        program: params.program,
        academic_session: params.academic_session,
        fee_type: String(params.fee_type ?? 'Tuition'),
      },
      quote: {
        payout_currency: 'BDT',
        payout_amount: payoutAmount,
        recipient_gets: payoutAmount,
        source_currency: String(params.currency ?? 'USD').toUpperCase(),
        source_amount: payoutAmount,
        source_fee: fee,
        total_debit: payoutAmount + fee,
        available_balance: walletBalance(),
        post_transfer_balance: walletBalance() - (payoutAmount + fee),
        fx_rate: 1,
        fx_label: `1 ${String(params.currency ?? 'USD').toUpperCase()} = 1.00 BDT`,
        settlement_eta: 'Processing within 2 hours',
      },
    });
  }
  if (path === UI_ROUTES.education.history) return ok({ education_fees: [] });
  if (path.startsWith('/education-fee/details/')) return ok({ education_fee: {} });

  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.education.store) {
    const amount = Number(payload.amount ?? 0);
    const fee = 15;
    const totalDebit = amount + fee;
    const nextBalance = setWalletBalance(walletBalance() - totalDebit);
    const tx = pushTx({
      reference: makeMockReference('E'),
      type: 'education_fee',
      amount,
      fee,
      net_amount: totalDebit,
      total_debit: totalDebit,
      direction: 'debit',
      currency: String(payload.currency ?? 'USD').toUpperCase(),
      description: 'Education fee submitted',
      created_at: nowIso(),
      metadata: {
        institution: payload.institution_name,
        fee_type: payload.fee_type,
        student_id: payload.student_id,
      },
      status: 'PROCESSING',
    });

    return ok({
      education_fee: {
        education_fee_id: `education-${Date.now()}`,
        amount,
        wallet_debit_amount: totalDebit,
        wallet_debit_currency: String(payload.currency ?? 'USD').toUpperCase(),
        charge: fee,
        status: 'PROCESSING',
        status_text: 'Processing',
        institution: payload.institution_name,
        student_id: payload.student_id,
        fee_type: payload.fee_type,
        timeline: [],
      },
      transaction: { reference: tx.reference, trx: tx.reference, created_at: tx.created_at },
      new_balance: nextBalance,
    });
  }

  return undefined;
}

export const educationRoutes: DemoRoutes = { get, post };
