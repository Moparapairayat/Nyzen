import { Platform } from 'react-native';
import type { StatementEntry } from '../../lib/api/types';
import { formatCurrencyAmount } from '../../lib/money/currencyStore';

export type StatementHolder = {
  name: string;
  zenTag?: string;
  mobile?: string;
  email?: string;
  address?: string;
};

export type StatementPdfInput = {
  holder: StatementHolder;
  walletId?: string;
  periodLabel: string;
  periodStart?: string;
  periodEnd?: string;
  currency: string;
  opening: number;
  closing: number;
  moneyIn: number;
  moneyOut: number;
  entries: StatementEntry[];
  /**
   * The server's record of this statement: its number, the seal only NyZen can make, and the
   * address that checks it. Without one the PDF says plainly that it cannot be verified.
   */
  issued?: { statementNo: string; seal: string; verifyUrl: string } | null;
  /** A data: URI of the white logo; the name is set in type when it is missing. */
  logoDataUri?: string;
  generatedAt?: Date;
};

// Loaded only when present, so an app build without these native modules still runs.
let printModule: any = null;
let sharingModule: any = null;
if (Platform.OS !== 'web') {
  try {
    printModule = require('expo-print');
  } catch {
    printModule = null;
  }
  try {
    sharingModule = require('expo-sharing');
  } catch {
    sharingModule = null;
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const esc = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const toDate = (value?: string | Date | null) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const dayText = (value?: string | Date | null) => {
  const date = toDate(value);
  return date ? `${String(date.getDate()).padStart(2, '0')} ${MONTHS[date.getMonth()]} ${date.getFullYear()}` : '';
};

const timeText = (value?: string | Date | null) => {
  const date = toDate(value);
  if (!date) return '';
  const hours = date.getHours();
  return `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
};

const humanize = (value?: string) =>
  String(value ?? 'Other')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim() || 'Other';

/** A short, stable fingerprint, for the number of a copy made without the server. */
function fingerprint(text: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 16777619) >>> 0;
    b = Math.imul(b ^ (code + index), 2246822519) >>> 0;
  }
  return (a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')).toUpperCase();
}

/** The verification code drawn as crisp SVG squares. */
function qrSvg(value: string, size: number) {
  try {
    const qrcode = require('qrcode');
    const matrix = qrcode.create(value, { errorCorrectionLevel: 'M' }).modules;
    const count: number = matrix.size;
    const cell = size / (count + 2);
    let path = '';
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (matrix.get(row, col)) {
          path += `M${((col + 1) * cell).toFixed(2)} ${((row + 1) * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#01443D"/></svg>`;
  } catch {
    return '';
  }
}

type Line = {
  date: string;
  time: string;
  title: string;
  detail: string;
  reference: string;
  debit: number;
  credit: number;
  fee: number;
  balance: number;
  state: 'done' | 'pending' | 'failed';
};

/** The statement as a printable document, laid out the way a bank's would be. */
export function buildStatementHtml(input: StatementPdfInput): string {
  const money = (value: number) => esc(formatCurrencyAmount(value, input.currency as any));
  const generated = input.generatedAt ?? new Date();

  // Oldest first, each line carrying the balance after it, the way statements read.
  const sorted = [...input.entries].sort(
    (left, right) => (toDate(left.created_at)?.getTime() ?? 0) - (toDate(right.created_at)?.getTime() ?? 0),
  );
  let running = input.opening;
  let creditCount = 0;
  let debitCount = 0;
  let fees = 0;
  const spend = new Map<string, number>();

  const lines: Line[] = sorted.map((entry) => {
    const amount = Math.abs(Number(entry.amount ?? entry.net_amount ?? 0)) || 0;
    const debit = String(entry.direction).toLowerCase() === 'debit';
    const status = String(entry.status ?? '').toLowerCase();
    const state: Line['state'] = /fail|reject|cancel|error|revers/.test(status)
      ? 'failed'
      : /pend|process|review|initiat|hold/.test(status)
        ? 'pending'
        : 'done';
    const fee = Math.abs(Number(entry.fee ?? 0)) || 0;
    if (state !== 'failed') {
      running += debit ? -amount : amount;
      if (debit) {
        debitCount += 1;
        const kind = humanize(entry.type ?? entry.title);
        spend.set(kind, (spend.get(kind) ?? 0) + amount);
      } else {
        creditCount += 1;
      }
      fees += fee;
    }
    return {
      date: dayText(entry.created_at),
      time: timeText(entry.created_at),
      title: String(entry.title ?? humanize(entry.type)),
      detail: String(entry.subtitle ?? entry.note ?? '').trim(),
      reference: String(entry.reference ?? '').trim(),
      debit: debit ? amount : 0,
      credit: debit ? 0 : amount,
      fee,
      balance: running,
      state,
    };
  });

  const net = input.moneyIn - input.moneyOut;
  const draftNo = `NZS-${(toDate(input.periodStart) ?? generated).getFullYear()}${String(
    (toDate(input.periodStart) ?? generated).getMonth() + 1,
  ).padStart(
    2,
    '0',
  )}-${fingerprint(`${input.walletId ?? input.holder.name}|${input.periodStart}|${input.periodEnd}`).slice(0, 6)}`;
  const issued = input.issued ?? null;
  const statementNo = issued?.statementNo ?? draftNo;

  // Where the money went: the five largest kinds of spending, the rest together.
  const spendRows = [...spend.entries()].sort((a, b) => b[1] - a[1]);
  const topSpend = spendRows.slice(0, 5);
  const otherSpend = spendRows.slice(5).reduce((sum, [, value]) => sum + value, 0);
  if (otherSpend > 0) topSpend.push(['Everything else', otherSpend]);
  const spendTotal = topSpend.reduce((sum, [, value]) => sum + value, 0) || 1;

  // The white logo, recoloured to jade through a mask so it prints on paper.
  const logo = input.logoDataUri
    ? `<div class="logo" style="-webkit-mask-image:url(${input.logoDataUri});mask-image:url(${input.logoDataUri})"></div>`
    : '<div class="logoText">NyZen</div>';
  const watermark = input.logoDataUri ? `<img class="watermark" src="${input.logoDataUri}" alt=""/>` : '';

  // Fine interlaced waves, the kind printed on cheques and certificates.
  const guilloche = (() => {
    const width = 720;
    const height = 34;
    const paths: string[] = [];
    for (let k = 0; k < 14; k += 1) {
      let d = '';
      for (let x = 0; x <= width; x += 4) {
        const y =
          height / 2 +
          Math.sin(x / 23 + k * 0.45) * (height * 0.28) * Math.cos(x / 97 + k * 0.2) +
          Math.sin(x / 7.5 + k) * 1.2;
        d += `${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(2)}`;
      }
      paths.push(`<path d="${d}" />`);
    }
    return `<svg class="guilloche" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="#007A6C" stroke-width=".45" stroke-opacity=".55">${paths.join('')}</g></svg>`;
  })();

  const microtext = `NYZEN SECURE STATEMENT ${statementNo} · `.repeat(14);

  const accountRows = [
    ['Account holder', input.holder.name],
    ['ZenTag', input.holder.zenTag],
    ['Wallet ID', input.walletId],
    ['Currency', input.currency],
    ['Statement no.', statementNo],
    ['Statement date', dayText(generated)],
  ]
    .filter(([, value]) => String(value ?? '').trim())
    .map(([label, value]) => `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>`)
    .join('');

  const addressLines = [
    input.holder.name,
    ...(() => {
      // An address reads on two lines at most, the way it would on an envelope.
      const parts = (input.holder.address ?? '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length <= 2) return parts;
      const half = Math.ceil(parts.length / 2);
      return [parts.slice(0, half).join(', '), parts.slice(half).join(', ')];
    })(),
    input.holder.mobile,
    input.holder.email,
  ]
    .filter((line) => String(line ?? '').trim())
    .map((line, index) => (index === 0 ? `<b>${esc(line)}</b>` : `<span>${esc(line)}</span>`))
    .join('');

  const tableRows = lines
    .map(
      (line) => `<tr class="${line.state}">
        <td class="date">${esc(line.date)}<small>${esc(line.time)}</small></td>
        <td class="desc">${esc(line.title)}${line.detail ? `<small>${esc(line.detail)}</small>` : ''}${
          line.fee > 0 ? `<small>Includes fee ${money(line.fee)}</small>` : ''
        }${line.state === 'failed' ? '<small class="flag">Failed · not included in balance</small>' : ''}${
          line.state === 'pending' ? '<small class="flag pend">Pending · may still change</small>' : ''
        }</td>
        <td class="ref">${esc(line.reference)}</td>
        <td class="num">${line.debit ? money(line.debit) : ''}</td>
        <td class="num">${line.credit ? money(line.credit) : ''}</td>
        <td class="num bal">${line.state === 'failed' ? '—' : money(line.balance)}</td>
      </tr>`,
    )
    .join('');

  const spendHtml = topSpend.length
    ? topSpend
        .map(
          ([label, value]) =>
            `<tr><td>${esc(label)}</td><td class="bar"><i style="width:${((value / spendTotal) * 100).toFixed(1)}%"></i></td><td class="num">${money(value)}</td><td class="pct">${Math.round((value / spendTotal) * 100)}%</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="muted">No spending in this period.</td></tr>';

  const period = `${dayText(input.periodStart)}${input.periodEnd ? ` to ${dayText(input.periodEnd)}` : ''}`;
  const font = "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

  return `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(statementNo)}</title>
<style>
  @page {
    size: A4;
    margin: 13mm 13mm 19mm;
    @top-center { content: "${microtext.slice(0, 300)}"; font: 3.2px ${font}; color: #A9C4BD; letter-spacing: .2px; }
    @bottom-left { content: "NyZen statement ${statementNo}"; font: 7.5px ${font}; color: #7C8B88; white-space: nowrap; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 7.5px ${font}; color: #7C8B88; }
  }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; }
  body { font-family: ${font}; color: #111A18; font-size: 9.6px; line-height: 1.4; }
  .serif { font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Noto Serif', serif; }

  .watermark { position: fixed; top: 46%; left: 50%; width: 420px; transform: translate(-50%, -50%) rotate(-28deg);
    filter: brightness(0); opacity: .03; z-index: -1; }

  /* Letterhead */
  .head { display: flex; justify-content: space-between; align-items: flex-end; }
  .logo { width: 118px; height: 35px; background: #01443D; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
    -webkit-mask-size: contain; mask-size: contain; -webkit-mask-position: left center; mask-position: left center; }
  .logoText { font-size: 26px; font-weight: 800; color: #01443D; letter-spacing: .3px; }
  .tagline { margin-top: 5px; font-size: 7.5px; letter-spacing: 2.6px; color: #5B6B68; font-weight: 600; }
  .issuer { text-align: right; font-size: 8.4px; color: #4B5A57; line-height: 1.55; }
  .issuer b { color: #01443D; font-size: 9.2px; }
  .rule { margin-top: 10px; height: 2.4px; background: linear-gradient(90deg, #01443D, #007A6C 55%, #16B89C); border-radius: 2px; }
  .guilloche { display: block; width: 100%; height: 26px; margin-top: 2px; }

  /* Title and addressee */
  .titleRow { margin-top: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
  h1 { margin: 0; font-size: 25px; font-weight: 500; letter-spacing: .2px; color: #0B1F1C; }
  .periodBox { text-align: right; }
  .periodBox span { display: block; font-size: 7.5px; letter-spacing: 1.8px; color: #6B7A77; font-weight: 700; }
  .periodBox b { display: block; margin-top: 2px; font-size: 11px; }
  .top { margin-top: 12px; display: flex; gap: 18px; }
  .address { flex: 1.05; min-height: 92px; padding: 12px 14px; border-left: 3px solid #007A6C; background: #F5F9F8; }
  .address span, .address b { display: block; }
  .address b { font-size: 11px; margin-bottom: 3px; }
  .address span { color: #3E4D4A; }
  .account { flex: 1; border-collapse: collapse; align-self: flex-start; }
  .account th, .account td { padding: 3.6px 0; border-bottom: .6px solid #E2E9E7; font-size: 9px; }
  .account th { text-align: left; color: #6B7A77; font-weight: 500; }
  .account td { text-align: right; font-weight: 600; }

  /* Summary */
  h2 { margin: 18px 0 7px; font-size: 10px; letter-spacing: 1.6px; color: #01443D; font-weight: 800; }
  .row2 { display: flex; gap: 18px; align-items: flex-start; }
  .summary { flex: 1; border-collapse: collapse; }
  .summary td { padding: 6px 2px; border-bottom: .6px solid #E2E9E7; font-size: 10px; }
  .summary td.num { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
  .summary td small { color: #7C8B88; margin-left: 4px; }
  .summary tr.total td { border-bottom: 3px double #111A18; font-weight: 800; font-size: 11.5px; padding-top: 8px; }
  .summary tr.total td:first-child { color: #01443D; }
  .spend { flex: 1; border-collapse: collapse; }
  .spend td { padding: 4.6px 2px; font-size: 9px; border-bottom: .6px solid #EEF2F1; }
  .spend td:first-child { width: 36%; padding-right: 8px; }
  .spend td.bar { width: 30%; padding-right: 8px; }
  .spend td.bar i { display: block; height: 5px; border-radius: 3px; background: #007A6C; }
  .spend td.num { text-align: right; font-weight: 600; white-space: nowrap; }
  .spend td.pct { text-align: right; color: #6B7A77; width: 30px; }
  .muted { color: #7C8B88; }
  .pos { color: #0F7A3D; }

  /* Transactions */
  table.tx { width: 100%; border-collapse: collapse; }
  table.tx thead { display: table-header-group; }
  table.tx th { font-size: 7.6px; letter-spacing: 1.2px; text-align: left; color: #fff; background: #01443D; padding: 6px 6px; font-weight: 700; }
  table.tx th.num { text-align: right; }
  table.tx td { padding: 6px 6px; border-bottom: .6px solid #E2E9E7; vertical-align: top; font-size: 9.2px; }
  table.tx tr { page-break-inside: avoid; }
  table.tx tbody tr:nth-child(even) td { background: #F8FBFA; }
  table.tx td small { display: block; color: #7C8B88; font-size: 7.8px; margin-top: 1px; }
  table.tx td.date { width: 62px; white-space: nowrap; }
  table.tx td.ref { width: 88px; font-family: 'SF Mono', Menlo, Consolas, monospace; font-size: 7.6px; color: #5B6B68; word-break: break-all; }
  table.tx td.num { width: 72px; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  table.tx td.bal { font-weight: 700; }
  table.tx tr.failed td { color: #9AA6A3; }
  table.tx tr.failed td.num { text-decoration: line-through; }
  table.tx small.flag { color: #B91C1C; font-weight: 600; }
  table.tx small.flag.pend { color: #B45309; }
  table.tx tr.edge td { background: #EAF4F1 !important; font-weight: 700; border-bottom: 1px solid #BFD9D2; }
  table.tx tr.edge td.desc { font-style: italic; }
  table.tx tr.total td { border-top: 1.2px solid #111A18; border-bottom: 3px double #111A18; font-weight: 800; background: #fff !important; }
  .end { margin: 14px 0 0; text-align: center; font-size: 8px; letter-spacing: 3px; color: #7C8B88; }

  /* Authentication */
  .auth { margin-top: 16px; display: flex; gap: 16px; align-items: center; padding: 12px 14px; border: .8px solid #CFE0DB; border-radius: 6px; page-break-inside: avoid; }
  .qr { flex: none; padding: 3px; border: .6px solid #D5E3DF; background: #fff; }
  .authText b { display: block; font-size: 10px; color: #01443D; }
  .authText p { margin: 3px 0 0; color: #5B6B68; font-size: 8.4px; }
  .authText code { font-family: 'SF Mono', Menlo, Consolas, monospace; color: #0B1F1C; font-size: 8.4px; }
  .sign { margin-left: auto; text-align: center; width: 150px; }
  .sign .script { font-family: 'Snell Roundhand', 'Segoe Script', 'Brush Script MT', cursive; font-size: 19px; color: #01443D; line-height: 1; }
  .sign .line { margin-top: 3px; border-top: .8px solid #111A18; padding-top: 3px; font-size: 7.6px; color: #5B6B68; letter-spacing: .6px; }
  .stamp { flex: none; width: 84px; height: 84px; border-radius: 50%; border: 1.6px solid #007A6C; outline: .6px solid #007A6C; outline-offset: -6px;
    color: #007A6C; display: flex; flex-direction: column; align-items: center; justify-content: center; transform: rotate(-14deg); opacity: .9; }
  .stamp b { font-size: 10px; letter-spacing: 1.8px; }
  .stamp span { font-size: 6px; letter-spacing: 1px; font-weight: 700; }
  .legal { margin-top: 12px; font-size: 7.4px; color: #7C8B88; line-height: 1.5; text-align: justify; }
</style></head><body>
  ${watermark}

  <div class="head">
    <div>${logo}<div class="tagline">DIGITAL WALLET · PAYMENTS · CARDS</div></div>
    <div class="issuer"><b>NyZen</b><br/>support@nyzen.one<br/>nyzen.one</div>
  </div>
  <div class="rule"></div>
  ${guilloche}

  <div class="titleRow">
    <h1 class="serif">Account Statement</h1>
    <div class="periodBox"><span>STATEMENT PERIOD</span><b>${esc(period || input.periodLabel)}</b></div>
  </div>

  <div class="top">
    <div class="address">${addressLines}</div>
    <table class="account">${accountRows}</table>
  </div>

  <div class="row2">
    <div style="flex:1">
      <h2>ACCOUNT SUMMARY</h2>
      <table class="summary">
        <tr><td>Opening balance on ${esc(dayText(input.periodStart))}</td><td class="num">${money(input.opening)}</td></tr>
        <tr><td>Money in<small>${creditCount} ${creditCount === 1 ? 'credit' : 'credits'}</small></td><td class="num pos">+ ${money(input.moneyIn)}</td></tr>
        <tr><td>Money out<small>${debitCount} ${debitCount === 1 ? 'debit' : 'debits'}</small></td><td class="num">− ${money(input.moneyOut)}</td></tr>
        <tr><td>Fees and charges<small>included above</small></td><td class="num">${money(fees)}</td></tr>
        <tr class="total"><td>Closing balance on ${esc(dayText(input.periodEnd ?? generated))}</td><td class="num">${money(input.closing)}</td></tr>
      </table>
    </div>
    <div style="flex:1">
      <h2>WHERE YOUR MONEY WENT</h2>
      <table class="spend">${spendHtml}
        <tr><td class="muted">Net change</td><td></td><td class="num ${net < 0 ? '' : 'pos'}">${net < 0 ? '− ' : '+ '}${money(Math.abs(net))}</td><td></td></tr>
      </table>
    </div>
  </div>

  <h2>TRANSACTION DETAILS <span class="muted" style="letter-spacing:0;font-weight:500">· ${lines.length} ${lines.length === 1 ? 'transaction' : 'transactions'}</span></h2>
  <table class="tx">
    <thead><tr><th>DATE</th><th>DESCRIPTION</th><th>REFERENCE</th><th class="num">MONEY OUT</th><th class="num">MONEY IN</th><th class="num">BALANCE</th></tr></thead>
    <tbody>
      <tr class="edge"><td class="date">${esc(dayText(input.periodStart))}</td><td class="desc">Balance brought forward</td><td></td><td></td><td></td><td class="num bal">${money(input.opening)}</td></tr>
      ${tableRows || '<tr><td colspan="6" class="muted" style="text-align:center;padding:18px">No transactions in this period.</td></tr>'}
      <tr class="total"><td class="date">${esc(dayText(input.periodEnd ?? generated))}</td><td class="desc">Closing balance</td><td></td><td class="num">${money(input.moneyOut)}</td><td class="num">${money(input.moneyIn)}</td><td class="num bal">${money(input.closing)}</td></tr>
    </tbody>
  </table>
  <p class="end">*** END OF STATEMENT ***</p>

  <div class="auth">
    ${
      issued
        ? `<div class="qr">${qrSvg(issued.verifyUrl, 74)}</div>
    <div class="authText"><b>Verify this statement</b>
      <p>Scan the code or visit nyzen.one/verify/statement</p>
      <p>Statement no. <code>${esc(statementNo)}</code></p>
      <p>Security seal <code>${esc(issued.seal.replace(/(.{4})/g, '$1 ').trim())}</code></p>
    </div>`
        : `<div class="authText"><b>Copy for your records</b>
      <p>This copy was made without a connection to NyZen, so it carries no security seal.</p>
      <p>Download it again when you are online to get one that can be verified.</p>
    </div>`
    }
    <div class="sign"><div class="script">NyZen</div><div class="line">DIGITALLY SIGNED · ${esc(dayText(generated))}</div></div>
    <div class="stamp"><b>NYZEN</b><span>DIGITALLY</span><span>ISSUED</span></div>
  </div>

  <p class="legal">This statement is issued electronically by NyZen and is valid without a handwritten signature. It shows activity on your NyZen wallet in ${esc(
    input.currency,
  )} for the period stated; amounts in other currencies are converted at the rate that applied on the day of each transaction. Failed transactions are listed for your records and are not included in any balance or total. Pending items may still change. Please review this statement and tell us within 30 days at support@nyzen.one if anything looks wrong. Keep this document safe; it may contain personal and financial information.</p>
</body></html>`;
}

/** Reads the white logo from the app bundle as a data: URI for the PDF. */
export async function loadStatementLogo(): Promise<string | undefined> {
  try {
    const { userImages } = require('../../assets/userImages');
    const { Asset } = require('expo-asset');
    const asset = Asset.fromModule(userImages.wordmark);
    await asset.downloadAsync();
    const uri = asset.localUri ?? asset.uri;
    if (!uri) return undefined;
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new (globalThis as any).FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }
    const FileSystem = require('expo-file-system/legacy');
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
    return `data:image/png;base64,${base64}`;
  } catch {
    return undefined;
  }
}

/**
 * Makes the PDF and hands it to the share sheet (save to Files, send, print).
 * In the browser it opens the print dialog, where "Save as PDF" is one of the choices.
 */
export async function shareStatementPdf(input: StatementPdfInput, fileName: string) {
  const html = buildStatementHtml({ ...input, logoDataUri: input.logoDataUri ?? (await loadStatementLogo()) });

  if (Platform.OS === 'web') {
    const win = (globalThis as any).window?.open('', '_blank');
    if (!win) throw new Error('Allow pop-ups to download the statement.');
    win.document.write(html);
    win.document.title = fileName;
    win.document.close();
    setTimeout(() => win.print(), 400);
    return;
  }

  if (!printModule?.printToFileAsync) {
    throw new Error('Update the app to download statements as PDF.');
  }
  const { uri } = await printModule.printToFileAsync({ html, base64: false, width: 595, height: 842 });
  if (sharingModule?.isAvailableAsync && (await sharingModule.isAvailableAsync())) {
    await sharingModule.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: fileName,
    });
    return;
  }
  await printModule.printAsync({ uri });
}
