import { Code2 } from 'lucide-react';

interface ScriptButtonProps {
  onClick: () => void;
  variant?: 'light' | 'dark';
}

/**
 * Unified, high-visibility single-purpose SCRIPT button used across all 4 games.
 */
export function ScriptButton({ onClick, variant = 'light' }: ScriptButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="فتح SCRIPT"
      className={`group relative flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-xs font-black tracking-wider transition-all active:scale-95 shrink-0 ${
        variant === 'dark'
          ? 'bg-gradient-to-l from-[#0ea5e9] via-[#0284c7] to-[#0369a1] text-white border border-[#7dd3fc]/70 shadow-[0_0_16px_rgba(14,165,233,0.45)] hover:brightness-110'
          : 'bg-gradient-to-l from-[#0369a1] via-[#0c4a6e] to-[#0e3c6e] text-white border border-[#38bdf8]/80 shadow-[0_4px_14px_rgba(14,165,233,0.35)] hover:brightness-110'
      }`}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#38bdf8] opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#7dd3fc]" />
      </span>
      <Code2 className="w-4 h-4 text-[#bae6fd] shrink-0" />
      <span dir="ltr">SCRIPT</span>
    </button>
  );
}
