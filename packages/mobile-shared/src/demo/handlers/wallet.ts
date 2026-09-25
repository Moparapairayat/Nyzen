import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  type Transaction,
  balanceOf,
  buildWalletSummary,
  clone,
  demoFavorites,
  fail,
  findTransaction,
  makeMockReference,
  nowIso,
  ok,
  pushTx,
  rateBetween,
  recipientsFromTransactions,
  resolveRecipient,
  setBalanceOf,
  setWalletBalance,
  simpleReceipt,
  state,
  toNumber,
  walletBalance,
} from '../core';
import { UI_ROUTES } from '../../lib/api/routes';
import { getActiveCurrency } from '../../lib/money/currencyStore';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.dashboard) {
    return ok({
      user: clone(state.user),
    });
  }

  if (path === UI_ROUTES.user.walletSummary) return ok(buildWalletSummary());
  if (path === UI_ROUTES.user.walletRecipientRecent) return ok({ recipients: recipientsFromTransactions() });
  if (path === UI_ROUTES.user.walletRecipientFavorites) {
    return ok({ recipients: recipientsFromTransactions().filter((item) => item.is_favorite) });
  }
  if (path === UI_ROUTES.user.walletRecipientResolve)
    return ok({ recipient: resolveRecipient(params.identifier), fee: 0 });
  if (path === UI_ROUTES.user.walletTransferPreview) {
    const amount = toNumber(params.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const recipient = resolveRecipient(params.recipient);
    const currency = String(params.currency ?? getActiveCurrency()).toUpperCase();
    const fee = 0;
    const totalDebit = Number((amount + fee).toFixed(2));
    const availableBalance = balanceOf(currency);
    if (totalDebit > availableBalance) fail('Insufficient balance.', 422);
    return ok({
      recipient,
      quote: {
        currency,
        receiver_currency: currency,
        receiver_gets: Number(amount.toFixed(2)),
        amount: Number(amount.toFixed(2)),
        fee,
        total_debit: totalDebit,
        available_balance: Number(availableBalance.toFixed(2)),
        can_send: true,
      },
    });
  }
  if (path === UI_ROUTES.user.walletTransferHistory) {
    const page = Math.max(1, toNumber(params.page, 1));
    const limit = Math.max(1, toNumber(params.limit, 50));
    const rows = state.transactions.filter(
      (tx) => String(tx.type).toLowerCase() === 'transfer' && String(tx.direction).toLowerCase() === 'debit',
    );
    const start = (page - 1) * limit;
    const sliced = rows.slice(start, start + limit).map((tx) => {
      const amount = Number(tx.amount ?? 0);
      const fee = Number(tx.fee ?? 0);
      const netAmount = Number(tx.net_amount ?? amount);
      const counterpartyName =
        tx.counterparty?.name ?? tx.counterparty?.username ?? tx.counterparty?.mobile ?? 'Recipient';
      return {
        trx: tx.reference,
        trx_type: '-',
        amount: Math.abs(amount),
        charge: fee,
        total_amount: Math.abs(amount),
        final_amount: Math.abs(netAmount),
        remark: 'send_money',
        details: `Sent to ${counterpartyName}`,
        status: tx.status,
        status_text: tx.status,
        created_at: tx.created_at,
        created_at_diff: tx.created_at,
        note: tx.note,
        reference: tx.reference,
        other_data: {
          title: 'Send Money',
          subtitle: tx.note ?? tx.status,
          note: tx.note,
        },
      };
    });
    return ok({
      send_moneys: sliced,
      pagination: {
        current_page: page,
        last_page: Math.max(1, Math.ceil(rows.length / limit)),
        total: rows.length,
        per_page: limit,
      },
    });
  }

  if (path === UI_ROUTES.user.walletTransactions) {
    const page = Math.max(1, toNumber(params.page, 1));
    const limit = Math.max(1, toNumber(params.limit, 200));
    const type = String(params.type ?? '')
      .trim()
      .toUpperCase();
    const direction = String(params.direction ?? 'all').toLowerCase();
    const status = String(params.status ?? 'all').toLowerCase();
    const currency = String(params.currency ?? '')
      .trim()
      .toUpperCase();
    const search = String(params.search ?? '')
      .trim()
      .toLowerCase();
    const displayCurrency = String(params.display_currency ?? getActiveCurrency()).toUpperCase();
    const toneOf = (value: unknown) => {
      const text = String(value ?? '').toLowerCase();
      if (/pending|processing|initiated/.test(text)) return 'pending';
      if (/fail|reject|cancel/.test(text)) return 'failed';
      return 'completed';
    };
    let rows = state.transactions.filter((item: any) => {
      if (type && String(item.type).toUpperCase() !== type) return false;
      if (direction !== 'all' && String(item.direction).toLowerCase() !== direction) return false;
      if (status !== 'all' && toneOf(item.status) !== status) return false;
      if (currency && String(item.currency ?? 'USD').toUpperCase() !== currency) return false;
      if (search) {
        const haystack = [item.title, item.note, item.reference, item.counterparty?.name, item.counterparty?.username]
          .map((value) => String(value ?? '').toLowerCase())
          .join(' ');
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
    if (String(params.order ?? 'latest') === 'oldest') rows = [...rows].reverse();
    // Totals in the currency the customer is looking at.
    const inDisplay = (item: any) =>
      Number(item.amount ?? 0) * rateBetween(String(item.currency ?? 'USD').toUpperCase(), displayCurrency);
    const totalIn = rows
      .filter((item: any) => item.direction === 'credit')
      .reduce((sum, item) => sum + inDisplay(item), 0);
    const totalOut = rows
      .filter((item: any) => item.direction === 'debit')
      .reduce((sum, item) => sum + inDisplay(item), 0);
    const start = (page - 1) * limit;
    return ok({
      summary: {
        display_currency: displayCurrency,
        total_in: Number(totalIn.toFixed(2)),
        total_out: Number(totalOut.toFixed(2)),
        net_flow: Number((totalIn - totalOut).toFixed(2)),
        total_count: rows.length,
        pending_count: rows.filter((item: any) => toneOf(item.status) === 'pending').length,
      },
      transactions: clone(rows.slice(start, start + limit)),
      pagination: {
        current_page: page,
        last_page: Math.max(1, Math.ceil(rows.length / limit)),
        total: rows.length,
        per_page: limit,
      },
    });
  }

  if (path.startsWith('/wallet/transactions/') && path.endsWith('/receipt')) {
    const reference = decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? '');
    return ok(simpleReceipt(reference));
  }

  if (path.startsWith('/wallet/transactions/')) {
    const reference = decodeURIComponent(path.split('/').pop() ?? '');
    const tx = findTransaction(reference);
    if (!tx) fail('Transaction not found.', 404);
    const currentTx = tx as Transaction;
    return ok({
      transaction: {
        reference: currentTx.reference,
        direction: currentTx.direction,
        amount: currentTx.amount,
        fee: currentTx.fee,
        gross_amount: currentTx.amount,
        net_amount: currentTx.net_amount,
        type: currentTx.type,
        status: currentTx.status,
        created_at: currentTx.created_at,
        note: currentTx.note,
        currency: (currentTx as any).currency ?? 'USD',
        logo_url: (currentTx as any).logo_url ?? currentTx.metadata?.logo_url,
        metadata: currentTx.metadata ?? {},
      },
      source: {
        module: currentTx.type,
        id: currentTx.reference,
        status: currentTx.status,
        note: currentTx.note,
        extra: currentTx.metadata ?? {},
      },
      counterparty: currentTx.counterparty ?? {},
    });
  }

  if (path === '/dashboard/summary') {
    return ok({
      role: state.user.role,
      wallet_balance: walletBalance(),
      notifications: state.notifications.length,
      kyc_status: state.user.kv === 1 ? 'verified' : 'required',
    });
  }

  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.walletRecipientFavorite) {
    const recipient = resolveRecipient(payload.recipient);
    const key = String(recipient.username ?? recipient.mobile ?? '').trim();
    if (payload.favorite) demoFavorites.add(key);
    else demoFavorites.delete(key);
    return ok({ recipient: { ...recipient, is_favorite: demoFavorites.has(key) } });
  }
  if (path === UI_ROUTES.user.walletTransfer) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const currency = String(payload.currency ?? getActiveCurrency()).toUpperCase();
    if (amount > balanceOf(currency)) fail('Insufficient balance.', 422);
    const recipient = resolveRecipient(payload.recipient);
    const nextBalance = setBalanceOf(currency, balanceOf(currency) - amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee: 0,
      net_amount: amount,
      currency,
      type: 'transfer',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: {
        type: 'USER',
        username: recipient.username,
        mobile: recipient.mobile,
        name: recipient.display_name,
        avatar_url: recipient.avatar_url,
        country_code: recipient.country_code,
      },
    });
    return ok({ transaction: tx, wallet: { new_balance: nextBalance }, new_balance: nextBalance });
  }
  if (path === UI_ROUTES.user.walletDevFund) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const nextBalance = setWalletBalance(walletBalance() + amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'credit',
      amount,
      fee: 0,
      net_amount: amount,
      type: 'add_money',
      status: 'success',
      created_at: nowIso(),
      note: payload.note ?? 'Dev fund',
      counterparty: { type: 'SYSTEM', name: 'NyZen' },
    });
    return ok({ transaction: tx, wallet: { new_balance: nextBalance }, new_balance: nextBalance });
  }
  return undefined;
}

export const walletRoutes: DemoRoutes = { get, post };
