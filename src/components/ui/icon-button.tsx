"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./spinner";

export type IconButtonVariant = "ghost" | "secondary" | "primary" | "ember";
export type IconButtonSize = "sm" | "md" | "lg";

const variants: Record<IconButtonVariant, string> = {
  ghost: "text-text hover:bg-surface-2 active:bg-surface-2",
  secondary: "border border-border bg-surface text-text hover:bg-surface-2 active:bg-surface-2",
  primary: "bg-text text-bg hover:bg-text/88",
  ember: "bg-ember text-on-ember hover:bg-ember/90",
};

const sizes: Record<IconButtonSize, string> = {
  sm: "hit-area size-9 [&_svg]:size-[18px]",
  md: "size-11 [&_svg]:size-5",
  lg: "size-13 [&_svg]:size-6",
};

interface CommonProps {
  /** Accessible name (required: the button has no visible text). */
  label: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  /** Circle instead of the control radius. */
  round?: boolean;
  loading?: boolean;
  className?: string;
}

export type IconButtonProps = CommonProps &
  (
    | ({ href?: undefined } & Omit<ComponentProps<"button">, keyof CommonProps | "children">)
    | ({ href: string } & Omit<ComponentProps<typeof Link>, keyof CommonProps | "href" | "children">)
  );

/** Square icon-only button with a required accessible label. */
export function IconButton(props: IconButtonProps) {
  const { label, icon, variant = "ghost", size = "md", round, loading, className, ...rest } = props;
  const classes = cn(
    "relative inline-flex shrink-0 select-none items-center justify-center transition-[background-color,transform,opacity] duration-150 active:scale-[0.94] disabled:pointer-events-none disabled:opacity-40",
    round ? "rounded-full" : "rounded-control",
    variants[variant],
    sizes[size],
    className,
  );
  const content = loading ? <Spinner size={18} label={null} /> : icon;

  if (rest.href !== undefined) {
    const linkProps = rest as Omit<ComponentProps<typeof Link>, "className" | "children">;
    return (
      <Link {...linkProps} aria-label={label} title={label} className={classes}>
        {content}
      </Link>
    );
  }
  const { type = "button", disabled, ...buttonProps } = rest as ComponentProps<"button">;
  return (
    <button
      {...buttonProps}
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
    >
      {content}
    </button>
  );
}
