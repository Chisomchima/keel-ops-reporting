// Keel: the part of a ship that keeps it steady and on course. The mark is a hull line over a keel fin,
// in ink with the brand cobalt fin. Wordmark in Inter, tight tracking.
export function KeelMark({ size = 26 }: { size?: number }) {
  return (
    <svg className="keel-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#1c1d20" />
      <path d="M7 12.5c5.8 2.4 12.2 2.4 18 0" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M13 15.6 16 24l3-8.4c-2 .5-4 .5-6 0Z" fill="#5b8cff" />
    </svg>
  );
}

export function Brand() {
  return (
    <a className="brand" href="/" aria-label="Keel, operations reporting for Koya Talent, home">
      <KeelMark />
      <span className="brand-text">
        <span className="brand-name">Keel</span>
        <span className="brand-sub">for Koya Talent</span>
      </span>
    </a>
  );
}
