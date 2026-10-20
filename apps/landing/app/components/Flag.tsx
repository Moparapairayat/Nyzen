// Small drawn flags: Windows shows flag emoji as bare letters ("us"), so the page draws its own.
export type FlagCode = 'USD' | 'USDT' | 'BDT';

export function Flag({ code, size = 18 }: { code: FlagCode; size?: number }) {
  const width = Math.round(size * 1.4);
  const common = {
    width,
    height: size,
    className: 'flag',
    'aria-hidden': true,
    style: { borderRadius: 3, flex: 'none' as const, display: 'inline-block', verticalAlign: '-0.15em' },
  };

  if (code === 'USD') {
    return (
      <svg {...common} viewBox="0 0 28 20">
        <rect width="28" height="20" fill="#fff" />
        {[0, 2, 4, 6, 8, 10, 12].map((row) => (
          <rect key={row} y={row * (20 / 13)} width="28" height={20 / 13} fill="#B22234" />
        ))}
        <rect width="12" height={(20 / 13) * 7} fill="#3C3B6E" />
      </svg>
    );
  }
  if (code === 'USDT') {
    // Tether's mark: a white T with its bar, on Tether green.
    return (
      <svg {...common} viewBox="0 0 28 20">
        <rect width="28" height="20" fill="#26A17B" />
        <path d="M8.5 5.2h11v2.4h-4.3v8.6h-2.4V7.6H8.5z" fill="#fff" />
        <ellipse cx="14" cy="10.4" rx="6.4" ry="1.5" fill="none" stroke="#fff" strokeWidth="1.1" />
      </svg>
    );
  }
  return (
    <svg {...common} viewBox="0 0 28 20">
      <rect width="28" height="20" fill="#006A4E" />
      <circle cx="12.5" cy="10" r="5.4" fill="#F42A41" />
    </svg>
  );
}
