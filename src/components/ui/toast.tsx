"use client";

import type { ReactNode } from "react";
import { Toast } from "@base-ui/react/toast";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { cn } from "@/lib/cn";

export type ToastType = "info" | "success" | "error";

export interface ToastOptions {
  title: string;
  description?: string;
  type?: ToastType;
  /** Milliseconds before auto-dismiss. Default 4000; 0 keeps it until dismissed. */
  timeout?: number;
  /** One inline action, e.g. Undo. */
  action?: { label: string; onClick: () => void };
}

const manager = Toast.createToastManager();

/**
 * Show a toast from anywhere (components, event handlers, data code).
 *   toast("Saved")  ·  toast({ title: "Set deleted", action: { label: "Undo", onClick } })
 * Returns the toast id (pass to `dismissToast`).
 */
export function toast(options: string | ToastOptions): string {
  const o = typeof options === "string" ? { title: options } : options;
  return manager.add({
    title: o.title,
    description: o.description,
    type: o.type ?? "info",
    timeout: o.timeout ?? 4000,
    priority: o.type === "error" ? "high" : "low",
    actionProps: o.action ? { children: o.action.label, onClick: o.action.onClick } : undefined,
  });
}

export function dismissToast(id: string): void {
  manager.close(id);
}

/** Mount once near the root (the app shell does this). */
export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider toastManager={manager} limit={3}>
      {children}
      <Toast.Portal>
        <Toast.Viewport
          data-toast-viewport
          className={cn(
            "fixed inset-x-0 z-(--z-toast) mx-auto w-[calc(100%-32px)] max-w-[420px] outline-none",
            "bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+12px)] lg:right-8 lg:bottom-8 lg:left-auto",
          )}
        >
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((t) => (
    <Toast.Root
      key={t.id}
      toast={t}
      data-toast-root
      swipeDirection={["down", "up", "right"]}
      className={cn(
        "[--gap:8px] [--peek:8px] [--scale:calc(max(0,1-(var(--toast-index)*0.05)))] [--shrink:calc(1-var(--scale))] [--height:var(--toast-frontmost-height,var(--toast-height))]",
        "[--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))]",
        "absolute right-0 bottom-0 left-0 z-[calc(1000-var(--toast-index))] origin-bottom select-none",
        "h-(--height) data-expanded:h-(--toast-height)",
        "[transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))]",
        "data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
        "data-starting-style:[transform:translateY(120%)] data-ending-style:opacity-0 data-limited:opacity-0",
        "[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(120%)]",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+120%))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+120%))_translateY(var(--offset-y))]",
        "[transition:transform_0.45s_var(--ease-out),opacity_0.3s,height_0.15s]",
        "rounded-card bg-text text-bg shadow-float",
      )}
    >
      <Toast.Content className="flex items-center gap-3 overflow-hidden py-3 pr-2 pl-4 transition-opacity duration-200 data-behind:opacity-0 data-expanded:opacity-100">
        {t.type === "success" ? (
          <CircleCheck aria-hidden className="size-5 shrink-0" />
        ) : t.type === "error" ? (
          <CircleAlert aria-hidden className="size-5 shrink-0" />
        ) : null}
        <div className="min-w-0 flex-1">
          <Toast.Title className="text-15 font-semibold" />
          <Toast.Description className="text-13 opacity-75" />
        </div>
        <Toast.Action className="h-9 shrink-0 rounded-control px-3 text-15 font-semibold text-bg underline-offset-4 hover:underline" />
        <Toast.Close
          aria-label="Dismiss"
          className="flex size-9 shrink-0 items-center justify-center rounded-control opacity-70 hover:opacity-100"
        >
          <X className="size-4" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}
