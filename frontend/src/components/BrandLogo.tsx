interface BrandLogoProps {
  /** Tamaño visual en clases Tailwind (ej. "h-10 w-10") */
  className?: string;
  /** 'color' usa <picture> WebP -> JPEG -> PNG; 'mono' usa SVG vectorial monocromático */
  variant?: 'color' | 'mono';
  /** Prioridad de carga (true para logos visibles above-the-fold) */
  priority?: boolean;
}

/**
 * Logo oficial de Buen Día Capilla optimizado para rendimiento y compatibilidad universal:
 * - Prioriza WebP (26 KB) en navegadores modernos (Chromium, Android, Safari).
 * - Fallback a JPEG progresivo (63 KB) y PNG universal.
 * - Incluye width/height intrínsecos (710x804) para evitar Cumulative Layout Shift (CLS).
 */
export function BrandLogo({
  className = 'h-10 w-10',
  variant = 'color',
  priority = true,
}: BrandLogoProps) {
  if (variant === 'mono') {
    return (
      <img
        src="/assets/logo.svg"
        alt="Buen Día Capilla"
        width={710}
        height={804}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        className={`object-contain select-none ${className}`}
      />
    );
  }

  return (
    <picture className={`block shrink-0 overflow-hidden rounded-lg bg-[#fffff0] ${className}`}>
      <source srcSet="/assets/logo.webp" type="image/webp" />
      <source srcSet="/assets/logo.jpeg" type="image/jpeg" />
      <img
        src="/assets/logo.png"
        alt="Buen Día Capilla"
        width={710}
        height={804}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        className="h-full w-full object-contain p-0.5 select-none"
      />
    </picture>
  );
}
