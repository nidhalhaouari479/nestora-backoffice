/* eslint-disable @next/next/no-img-element */

// AlmaDwell mark (graduation-cap house). On dark panels it sits on a white tile so the navy parts stay visible.
export function BrandLogo({ size = 42, onLight = false }: { size?: number; onLight?: boolean }) {
  return (
    <span className={`brand-logo${onLight ? "" : " on-dark"}`} style={{ width: size, height: size }} aria-hidden="true">
      <img src="/brand/almadwell-mark.png" alt="" width={size} height={size} />
    </span>
  );
}

// Text wordmark: « Alma » navy + « Dwell » blue (white / cyan on dark surfaces).
export function Wordmark({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className={`ad-wordmark${onDark ? " on-dark" : ""}`} role="img" aria-label="AlmaDwell">
      <span className="ad-wordmark-alma">Alma</span><span className="ad-wordmark-dwell">Dwell</span>
    </span>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? "brand-compact" : ""}`}>
      <BrandLogo />
      <div>
        <strong><Wordmark onDark /></strong>
        <small>Management System</small>
      </div>
    </div>
  );
}
