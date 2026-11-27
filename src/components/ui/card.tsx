import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type CardPadding = "none" | "sm" | "md" | "lg";

const paddings: Record<CardPadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
  lg: "p-5 sm:p-6",
};

const base = "block rounded-card border border-border bg-surface text-text";
const interactive =
  "transition-[background-color,border-color,transform] duration-150 ease-out hover:border-border-strong/50 active:scale-[0.99] active:bg-surface-2";

interface CardOwnProps {
  padding?: CardPadding;
  /** Use the recessed `surface-2` fill (for nested or secondary blocks). */
  muted?: boolean;
  className?: string;
}

export type CardProps = CardOwnProps &
  (
    | ({ href?: undefined } & Omit<ComponentProps<"div">, keyof CardOwnProps>)
    | ({ href: string } & Omit<ComponentProps<typeof Link>, keyof CardOwnProps | "href">)
  );

/** Flat card with a hairline border. Pass `href` to make the whole card a link. */
export function Card(props: CardProps) {
  const { padding = "md", muted, className, ...rest } = props;
  const classes = cn(base, paddings[padding], muted && "bg-surface-2", className);
  if (rest.href !== undefined) {
    return (
      <Link
        {...(rest as Omit<ComponentProps<typeof Link>, "className">)}
        className={cn(classes, interactive)}
      />
    );
  }
  return <div {...(rest as ComponentProps<"div">)} className={classes} />;
}
