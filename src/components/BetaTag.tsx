type BetaTagProps = {
  size?: 'xs' | 'sm';
  className?: string;
};

export function BetaTag({ size = 'sm', className = '' }: BetaTagProps) {
  const sizing =
    size === 'xs'
      ? 'px-1 py-[1px] text-[9px] rounded'
      : 'px-1.5 py-[1px] text-[10px] rounded-md';

  return (
    <span
      aria-label="Beta release"
      className={`inline-flex items-center border border-cobalt-200/90 bg-cobalt-50/90 font-mono leading-tight font-semibold tracking-wider text-cobalt-700 uppercase select-none dark:border-cobalt-500/35 dark:bg-cobalt-500/15 dark:text-cobalt-300 ${sizing} ${className}`.trim()}
    >
      Beta
    </span>
  );
}
