import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";
type Size = "md" | "sm";

const VARIANT: Record<Variant, string> = {
  primary: "border border-deep bg-brand text-white hover:bg-brand-strong disabled:border-line disabled:bg-neutral-soft disabled:text-muted",
  secondary: "border border-line bg-surface text-ink hover:bg-neutral-soft disabled:text-muted",
  danger: "border border-busy bg-surface text-busy hover:bg-busy-soft disabled:border-line disabled:text-muted",
  ghost: "border border-transparent text-brand-strong hover:bg-brand-soft disabled:text-muted",
};
const SIZE: Record<Size, string> = { md: "min-h-11 px-5 text-base", sm: "min-h-9 px-3 text-sm" };

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export function Button({ variant = "secondary", size = "md", loading = false, className = "", children, disabled, type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold keycap disabled:cursor-not-allowed ${VARIANT[variant]} ${SIZE[size]} ${className}`}
      {...rest}
    >
      {loading && <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}
