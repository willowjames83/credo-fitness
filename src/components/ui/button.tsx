"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./spinner";

export type ButtonVariant = "primary" | "ember" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold " +
  "transition-[background-color,border-color,color,transform,opacity] duration-150 ease-out " +
  "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40 aria-busy:opacity-75 " +
  "[&_svg]:shrink-0";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-text text-bg hover:bg-text/88 active:bg-text/80",
  ember: "bg-ember text-on-ember hover:bg-ember/90 active:bg-ember/85",
  secondary:
    "border border-border bg-surface text-text hover:border-border-strong/60 hover:bg-surface-2 active:bg-surface-2",
  // The one quiet secondary action: text-2, darkening on hover.
  ghost: "text-text-2 hover:bg-surface-2 hover:text-text active:bg-surface-2",
  danger: "bg-danger text-on-danger hover:bg-danger/90 active:bg-danger/85",
};

const sizes: Record<ButtonSize, string> = {
  sm: "hit-area h-9 px-3.5 text-13 [&_svg]:size-4",
  md: "h-11 px-4.5 text-15 [&_svg]:size-[18px]",
  lg: "h-13 px-6 text-17 [&_svg]:size-5",
};

/** Class names for a button look, for elements that cannot use `<Button>`. */
export function buttonStyles({
  variant = "primary",
  size = "md",
  block = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
} = {}): string {
  return cn(base, variants[variant], sizes[size], block && "w-full", className);
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Stretch to the container width. */
  block?: boolean;
  /** Shows a spinner, disables the button and sets `aria-busy`. */
  loading?: boolean;
  /** Icon before the label (a lucide icon element). */
  leadingIcon?: ReactNode;
  /** Icon after the label. */
  trailingIcon?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export type ButtonProps = CommonProps &
  (
    | ({ href?: undefined } & Omit<ComponentProps<"button">, keyof CommonProps>)
    | ({ href: string } & Omit<ComponentProps<typeof Link>, keyof CommonProps | "href">)
  );

/**
 * The one button. `primary` is high-contrast neutral (default); `ember` is reserved for the single
 * screen-level action; `secondary`, `ghost`, `danger` as named. Pass `href` to render a link.
 */
export function Button(props: ButtonProps) {
  const {
    variant = "primary",
    size = "md",
    block,
    loading = false,
    leadingIcon,
    trailingIcon,
    className,
    children,
    ...rest
  } = props;
  const classes = buttonStyles({ variant, size, block, className });
  const content = (
    <>
      {loading ? <Spinner size={size === "lg" ? 20 : 16} label={null} /> : leadingIcon}
      {children}
      {trailingIcon}
    </>
  );

  if (rest.href !== undefined) {
    const linkProps = rest as Omit<ComponentProps<typeof Link>, "className">;
    return (
      <Link {...linkProps} className={classes} aria-busy={loading || undefined}>
        {content}
      </Link>
    );
  }

  const { type = "button", disabled, ...buttonProps } = rest as ComponentProps<"button">;
  return (
    <button
      {...buttonProps}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
    >
      {content}
    </button>
  );
}
