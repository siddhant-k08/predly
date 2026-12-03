"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import {
  Children,
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "@/lib/format";

export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

type ButtonVariant = "primary" | "secondary" | "ghost" | "yes" | "no" | "outline";
type ButtonSize = "sm" | "md" | "lg";

export function buttonClass({ variant = "primary", size = "md" }: { variant?: ButtonVariant; size?: ButtonSize } = {}): string {
  return cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md",
    "transition-colors duration-150 ease-out-quart disabled:pointer-events-none disabled:opacity-40",
    focusRing,
    size === "sm" && "h-8 px-3 text-xs font-medium",
    size === "md" && "h-10 px-4 text-sm font-medium",
    size === "lg" && "h-11 px-5 text-sm font-semibold",
    variant === "primary" && "bg-primary text-primary-foreground hover:bg-primary/85",
    variant === "secondary" && "border border-border bg-secondary text-secondary-foreground hover:border-border-strong hover:bg-accent",
    variant === "outline" && "border border-border-strong bg-transparent hover:bg-accent",
    variant === "ghost" && "text-muted-foreground hover:bg-accent hover:text-foreground",
    variant === "yes" && "bg-yes text-yes-foreground hover:bg-yes/90",
    variant === "no" && "bg-no text-no-foreground hover:bg-no/90",
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading, disabled, children, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonClass({ variant, size }), className)}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  ),
);
Button.displayName = "Button";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("border border-border bg-card text-card-foreground", className)} {...props} />;
}

export function CardHeader({ title, action, subtitle }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 border-b border-border px-4 py-2.5">
      <div className="min-w-0">
        <h2 className="eyebrow">{title}</h2>
        {subtitle && <p className="mt-1 text-xs text-subtle">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, aside }: { title: ReactNode; description?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-border pb-5">
      <div className="min-w-0 space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {aside}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm tabular-nums",
      "transition-colors duration-150 ease-out-quart placeholder:text-subtle hover:border-border-strong",
      "aria-[invalid=true]:border-destructive",
      focusRing,
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("eyebrow", className)} {...props} />;
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "neutral" | "yes" | "no" | "warning" | "primary";
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-xs font-medium",
        tone === "neutral" && "bg-muted text-muted-foreground",
        tone === "yes" && "bg-yes-soft text-yes",
        tone === "no" && "bg-no-soft text-no",
        tone === "warning" && "bg-warning-soft text-warning",
        tone === "primary" && "bg-accent text-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Dot({ tone = "neutral", className }: { tone?: "neutral" | "yes" | "no" | "warning"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block h-1.5 w-1.5 shrink-0 rounded-full",
        tone === "neutral" && "bg-subtle",
        tone === "yes" && "bg-yes",
        tone === "no" && "bg-no",
        tone === "warning" && "bg-warning",
        className,
      )}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-sm bg-muted", className)} aria-hidden />;
}

export function ErrorState({ title, error, onRetry }: { title: string; error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : "This is usually a network hiccup.";
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border border-border border-l-2 border-l-destructive bg-card p-4">
      <div className="flex items-center gap-2 text-destructive">
        <AlertCircle className="h-4 w-4" aria-hidden />
        <p className="text-sm font-medium">{title}</p>
      </div>
      <p className="text-xs text-muted-foreground">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-10">
      {icon && <div className="text-subtle">{icon}</div>}
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {body && <p className="max-w-md text-sm text-muted-foreground">{body}</p>}
      </div>
      {action}
    </div>
  );
}

export function Stat({ label, value, hint, className }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="eyebrow">{label}</p>
      <p className="mt-1.5 truncate font-mono text-base tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
}

export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children);
  const n = items.length;
  return (
    <div
      className={cn(
        "grid gap-px border border-border bg-border",
        n === 3 ? "grid-cols-3" : "grid-cols-2",
        n === 4 && "md:grid-cols-4",
        n === 5 && "md:grid-cols-5",
        className,
      )}
    >
      {items.map((child, i) => (
        <div key={i} className={cn("min-w-0 bg-card px-4 py-3", n > 3 && n % 2 === 1 && i === n - 1 && "col-span-2 md:col-span-1")}>
          {child}
        </div>
      ))}
    </div>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; tone?: "yes" | "no" }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-12 items-center justify-between rounded-md border px-3 text-sm font-medium transition-colors duration-150 ease-out-quart",
              focusRing,
              !active && "border-border bg-background text-muted-foreground hover:border-border-strong hover:text-foreground",
              active && o.tone === "yes" && "border-yes/70 bg-yes-soft text-yes",
              active && o.tone === "no" && "border-no/70 bg-no-soft text-no",
              active && !o.tone && "border-foreground/60 bg-accent text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
