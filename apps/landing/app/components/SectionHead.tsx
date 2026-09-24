import type { ReactNode } from 'react';
import { Reveal } from './Reveal';

/** A numbered section opener: "01 · Everything money", a large title, and a line of context. */
export function SectionHead({
  index,
  label,
  title,
  sub,
  dark = false,
  center = false,
}: {
  index: string;
  label: string;
  title: ReactNode;
  sub?: ReactNode;
  dark?: boolean;
  center?: boolean;
}) {
  return (
    <Reveal className={`section-head${center ? ' center' : ''}`}>
      <span className={`section-index${dark ? ' dark' : ''}`}>
        <b>{index}</b>
        <i />
        {label}
      </span>
      <h2 className={`section-title${dark ? ' light' : ''}`}>{title}</h2>
      {sub ? <p className={`section-sub${dark ? ' light' : ''}`}>{sub}</p> : null}
    </Reveal>
  );
}
