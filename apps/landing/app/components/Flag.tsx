// Small drawn flags: Windows shows flag emoji as bare letters ("us"), so the page draws its own.
export type FlagCode = 'USD' | 'EUR' | 'GBP' | 'BDT';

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
  if (code === 'EUR') {
    return (
      <svg {...common} viewBox="0 0 28 20">
        <rect width="28" height="20" fill="#003399" />
        {Array.from({ length: 12 }, (_, index) => {
          const angle = (index / 12) * Math.PI * 2;
          return (
            <circle
              key={index}
              cx={Math.round((14 + Math.cos(angle) * 6) * 100) / 100}
              cy={Math.round((10 + Math.sin(angle) * 6) * 100) / 100}
              r="0.95"
              fill="#FFCC00"
            />
          );
        })}
      </svg>
    );
  }
  if (code === 'GBP') {
    return (
      <svg {...common} viewBox="0 0 28 20">
        <rect width="28" height="20" fill="#012169" />
        <path d="M0 0l28 20M28 0L0 20" stroke="#fff" strokeWidth="4" />
        <path d="M0 0l28 20M28 0L0 20" stroke="#C8102E" strokeWidth="1.6" />
        <path d="M14 0v20M0 10h28" stroke="#fff" strokeWidth="6" />
        <path d="M14 0v20M0 10h28" stroke="#C8102E" strokeWidth="3.4" />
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
