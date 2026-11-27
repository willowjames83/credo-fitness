"use client";

import type { ComponentProps } from "react";
import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { cn } from "@/lib/cn";

type RootProps = Omit<ComponentProps<typeof BaseTabs.Root>, "className"> & { className?: string };
type ListProps = Omit<ComponentProps<typeof BaseTabs.List>, "className"> & { className?: string };
type TabProps = Omit<ComponentProps<typeof BaseTabs.Tab>, "className"> & { className?: string };
type PanelProps = Omit<ComponentProps<typeof BaseTabs.Panel>, "className"> & { className?: string };

/**
 * Underlined tabs for switching views inside a screen (use SegmentedControl for 2–4 peer modes).
 *
 *   <Tabs defaultValue="week">
 *     <TabList><Tab value="week">Week</Tab><Tab value="month">Month</Tab></TabList>
 *     <TabPanel value="week">…</TabPanel>
 *   </Tabs>
 */
export function Tabs({ className, ...props }: RootProps) {
  return <BaseTabs.Root className={cn("flex flex-col", className)} {...props} />;
}

export function TabList({ className, children, ...props }: ListProps) {
  return (
    <BaseTabs.List
      className={cn(
        "relative flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]",
        className,
      )}
      {...props}
    >
      {children}
      <BaseTabs.Indicator className="absolute bottom-[-1px] left-0 h-0.5 w-(--active-tab-width) translate-x-(--active-tab-left) rounded-full bg-text transition-[translate,width] duration-200 ease-out" />
    </BaseTabs.List>
  );
}

export function Tab({ className, ...props }: TabProps) {
  return (
    <BaseTabs.Tab
      className={cn(
        "flex h-11 shrink-0 items-center text-15 font-semibold whitespace-nowrap text-text-3 transition-colors duration-150 hover:text-text-2 data-active:text-text focus-visible:outline-offset-[-2px]",
        className,
      )}
      {...props}
    />
  );
}

export function TabPanel({ className, ...props }: PanelProps) {
  return <BaseTabs.Panel className={cn("pt-5 outline-none", className)} {...props} />;
}
