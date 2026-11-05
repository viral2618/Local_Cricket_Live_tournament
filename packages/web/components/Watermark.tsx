/* the wordmark, tiled diagonally across the page background — cream and
   leather-red rows at a whisper, the brand as texture */
export default function Watermark() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      <div className="absolute -inset-[25%] flex flex-col gap-10" style={{ transform: 'rotate(-7deg)' }}>
        {Array.from({ length: 12 }).map((_, r) => (
          <div
            key={r}
            className="font-anton whitespace-nowrap"
            style={{
              fontSize: 150,
              lineHeight: 1,
              letterSpacing: '0.06em',
              color: r % 2 ? 'var(--gc-brand)' : 'var(--gc-text)',
              opacity: r % 2 ? 0.05 : 0.04,
              transform: `translateX(${r % 2 ? -180 : -60}px)`,
            }}
          >
            GULLYCAST&nbsp;GULLYCAST&nbsp;GULLYCAST&nbsp;GULLYCAST&nbsp;GULLYCAST&nbsp;GULLYCAST&nbsp;GULLYCAST&nbsp;GULLYCAST
          </div>
        ))}
      </div>
    </div>
  );
}
