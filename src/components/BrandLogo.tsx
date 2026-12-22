interface BrandLogoProps {
  brandName: string;
  logoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
}

export function BrandLogo({ brandName, logoUrl, size = 'md', light = false }: BrandLogoProps) {
  const cleanName = (brandName || 'JOBET').trim();
  const splitIdx = cleanName.length <= 2 ? 1 : Math.min(2, Math.floor(cleanName.length / 2));
  const part1 = cleanName.slice(0, splitIdx);
  const part2 = cleanName.slice(splitIdx);

  const textSize =
    size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-xl' : 'text-2xl';
  const imgSize =
    size === 'lg' ? 'h-10' : size === 'sm' ? 'h-7' : 'h-8';

  return (
    <span className="inline-flex items-center gap-2 select-none whitespace-nowrap shrink-0" dir="ltr">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={cleanName}
          referrerPolicy="no-referrer"
          className={`${imgSize} w-auto max-w-[120px] object-contain rounded-md`}
        />
      ) : (
        <svg
          viewBox="0 0 36 32"
          className={size === 'lg' ? 'h-9 w-10' : size === 'sm' ? 'h-6 w-7' : 'h-7 w-8'}
          aria-hidden="true"
        >
          <path
            d="M4 28L12 4H20L12 28H4Z"
            fill={light ? '#ffffff' : '#0a3d6e'}
          />
          <path
            d="M16 28L24 4H32L24 28H16Z"
            fill="#14a0e5"
          />
          <path
            d="M11 19L23 11L25 14L13 22L11 19Z"
            fill={light ? '#38bdf8' : '#0a3d6e'}
          />
        </svg>
      )}
      <span
        className={`${textSize} font-black italic tracking-tight leading-none`}
        style={{ fontFamily: '"Chakra Petch", "Cairo", sans-serif' }}
      >
        <span className={light ? 'text-white' : 'text-[#0a3d6e]'}>{part1}</span>
        <span className="text-[#14a0e5]">{part2}</span>
      </span>
    </span>
  );
}
