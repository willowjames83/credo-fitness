import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

interface ListRowOwnProps {
  title: ReactNode;
  description?: ReactNode;
  /** Icon or avatar before the text. Plain icons get a soft 32 px tile. */
  leading?: ReactNode;
  /** Value, switch or badge after the text. */
  trailing?: ReactNode;
  /** Show a chevron (default true for links). */
  chevron?: boolean;
  /** Destructive styling for the title (e.g. "Delete all data"). */
  destructive?: boolean;
  className?: string;
}

export type ListRowProps = ListRowOwnProps &
  (
    | ({ href: string; onClick?: never } & Omit<ComponentProps<typeof Link>, keyof ListRowOwnProps | "href" | "children">)
    | ({ href?: undefined; onClick: ComponentProps<"button">["onClick"] } & Omit<ComponentProps<"button">, keyof ListRowOwnProps | "children">)
    | ({ href?: undefined; onClick?: undefined } & Omit<ComponentProps<"div">, keyof ListRowOwnProps | "children">)
  );

/**
 * Settings/list row, ≥56 px. Renders a link with `href`, a button with `onClick`, or a plain row
 * (e.g. holding a Switch in `trailing`). Group rows with `<ListGroup>`.
 */
export function ListRow(props: ListRowProps) {
  const { title, description, leading, trailing, chevron, destructive, className, ...rest } = props;
  const interactive = rest.href !== undefined || rest.onClick !== undefined;
  const showChevron = chevron ?? rest.href !== undefined;

  const inner = (
    <>
      {leading ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-surface-2 text-text-2 [&_svg]:size-[18px]">
          {leading}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col py-3">
        <span className={cn("truncate text-15 font-medium", destructive ? "text-danger-ink" : "text-text")}>
          {title}
        </span>
        {description ? <span className="text-13 text-text-2">{description}</span> : null}
      </span>
      {trailing ? <span className="flex shrink-0 items-center text-15 text-text-2">{trailing}</span> : null}
      {showChevron ? <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" /> : null}
    </>
  );

  const classes = cn(
    "flex min-h-14 w-full items-center gap-3 px-4 text-left",
    interactive && "transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2",
    className,
  );

  if (rest.href !== undefined) {
    return (
      <Link {...(rest as Omit<ComponentProps<typeof Link>, "children">)} className={classes}>
        {inner}
      </Link>
    );
  }
  if (rest.onClick !== undefined) {
    const { type = "button", ...buttonProps } = rest as ComponentProps<"button">;
    return (
      <button {...buttonProps} type={type} className={classes}>
        {inner}
      </button>
    );
  }
  return (
    <div {...(rest as ComponentProps<"div">)} className={classes}>
      {inner}
    </div>
  );
}

/** A card of ListRows separated by inset hairlines. */
export function ListGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-card border border-border bg-surface",
        "[&>*+*]:border-t [&>*+*]:border-border",
        className,
      )}
      {...props}
    />
  );
}
