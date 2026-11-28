"use client";

import { createContext, useCallback, useContext, useImperativeHandle, useState, type MouseEvent, type ReactElement, type ReactNode, type Ref, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Drawer } from "vaul";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { MEDIA_TABLET, useMediaQuery } from "@/lib/use-media-query";
import { IconButton } from "./icon-button";

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Header title (also the accessible name). */
  title: ReactNode;
  /** Optional line under the title. */
  description?: ReactNode;
  /** Extra control in the header, left of the close button. */
  headerAction?: ReactNode;
  /** Body content; scrolls when tall. */
  children?: ReactNode;
  /** Sticky footer, typically the sheet's primary action(s). Pads for the home indicator. */
  footer?: ReactNode;
  /** Optional element that opens the sheet (otherwise control `open` yourself). */
  trigger?: ReactElement;
  /** Hide the close button (e.g. for a flow with explicit buttons). */
  hideClose?: boolean;
  /** Disable drag/backdrop/escape dismissal while something is in progress. */
  dismissible?: boolean;
  className?: string;
  /**
   * Receives the sheet's `leave` (see `useSheetLeave`) for actions defined outside the sheet,
   * such as a footer button: `leaveSheet(ref, () => router.push(href))`.
   */
  leaveRef?: Ref<Leave | null>;
}

function isInsideNestedDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-nested-dialog]") !== null;
}

export type Leave = (navigate: () => void) => void;
const LeaveContext = createContext<Leave>((navigate) => navigate());

/**
 * For a sheet action that changes the route (`router.push`/`replace`): `leave(() =>
 * router.push(href))` closes and unmounts the sheet synchronously, then navigates.
 *
 * Why: the App Router keeps the previous screen mounted but hidden, and updates to a hidden screen
 * are deferred, so a sheet merely closed before navigating stays in the DOM mid-close. Its drawer
 * then hosts the next screen's dialogs (a `ConfirmDialog` portals into the top drawer), which
 * opened nothing: Finish did nothing on the logger. Links inside a sheet do this on their own.
 */
export function useSheetLeave(): Leave {
  return useContext(LeaveContext);
}

/** `leave` through a sheet's `leaveRef` (navigates directly when the sheet is not mounted). */
export function leaveSheet(ref: RefObject<Leave | null>, navigate: () => void): void {
  (ref.current ?? ((go) => go()))(navigate);
}

/** A plain left click on an in-app link inside the sheet: the route is about to change. */
function isInAppNavigation(e: MouseEvent): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(a instanceof HTMLAnchorElement) || (a.target && a.target !== "_self") || a.hasAttribute("download")) return false;
  const url = new URL(a.href, window.location.href);
  return url.origin === window.location.origin && url.pathname !== window.location.pathname;
}

/**
 * The create/edit surface: a draggable bottom sheet on phones (Vaul) and a centred dialog from
 * 768 px (Base UI Dialog). Both trap focus, restore it on close and close on Escape. A sheet
 * that navigates unmounts first (`useSheetLeave`; in-app links inside it do so on their own).
 *
 * Layering (tokens in globals.css): tab bar and rail `--z-chrome` < sheets `--z-sheet` <
 * dialogs `--z-dialog` < toasts `--z-toast`. A `ConfirmDialog` opened while a sheet is open is
 * placed inside that sheet, so it stacks over it without closing it; toasts move to the top of
 * the screen while a sheet is open, so they never cover its footer.
 */
export function Sheet(props: SheetProps) {
  const isTablet = useMediaQuery(MEDIA_TABLET);
  const { onOpenChange } = props;
  const [left, setLeft] = useState(false);
  // Opened again after leaving (back on the screen): render the sheet again.
  if (left && props.open) setLeft(false);
  const leave = useCallback<Leave>(
    (navigate) => {
      flushSync(() => {
        setLeft(true);
        onOpenChange(false);
      });
      navigate();
    },
    [onOpenChange],
  );
  useImperativeHandle(props.leaveRef, () => leave, [leave]);
  const onClickCapture = (e: MouseEvent) => {
    if (isInAppNavigation(e)) leave(() => {});
  };
  if (left) return null;
  return (
    <LeaveContext.Provider value={leave}>
      {isTablet ? <DialogSheet {...props} onClickCapture={onClickCapture} /> : <DrawerSheet {...props} onClickCapture={onClickCapture} />}
    </LeaveContext.Provider>
  );
}

type InnerProps = SheetProps & { onClickCapture: (e: MouseEvent) => void };

function Header({
  title,
  description,
  headerAction,
  hideClose,
  onClose,
  Title,
  Description,
}: {
  title: ReactNode;
  description?: ReactNode;
  headerAction?: ReactNode;
  hideClose?: boolean;
  onClose: () => void;
  Title: (p: { className: string; children: ReactNode }) => ReactNode;
  Description: (p: { className: string; children: ReactNode }) => ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-gutter pt-2 pb-4 md:px-6 md:pt-6">
      <div className="min-w-0 flex-1 pt-1">
        <Title className="font-display display-tight text-30 text-text">{title}</Title>
        {description ? (
          <Description className="mt-1.5 text-15 text-text-2">{description}</Description>
        ) : null}
      </div>
      {headerAction}
      {hideClose ? null : (
        <IconButton
          label="Close"
          icon={<X />}
          variant="ghost"
          round
          onClick={onClose}
          className="-mr-2 bg-surface-2 hover:bg-border"
          size="sm"
        />
      )}
    </div>
  );
}

function Body({ children }: { children?: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-gutter pb-5 md:px-6">
      {children}
    </div>
  );
}

function Footer({ children }: { children?: ReactNode }) {
  if (!children) return <div className="pb-safe" />;
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-surface px-gutter pt-3 pb-[calc(12px+var(--safe-bottom))] md:flex-row md:justify-end md:px-6 md:pb-5">
      {children}
    </div>
  );
}

function DrawerSheet({
  open,
  onOpenChange,
  title,
  description,
  headerAction,
  children,
  footer,
  trigger,
  hideClose,
  dismissible = true,
  className,
  onClickCapture,
}: InnerProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} dismissible={dismissible} repositionInputs>
      {trigger ? <Drawer.Trigger asChild>{trigger}</Drawer.Trigger> : null}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-(--z-sheet) bg-scrim" />
        <Drawer.Content
          data-sheet-layer="drawer"
          onClickCapture={onClickCapture}
          // A ConfirmDialog opened over this sheet portals inside it (see confirm-dialog.tsx):
          // keep Escape and taps on it from dismissing the sheet underneath.
          onEscapeKeyDown={(e) => {
            if (isInsideNestedDialog(e.target)) e.preventDefault();
          }}
          onInteractOutside={(e) => {
            if (isInsideNestedDialog(e.target)) e.preventDefault();
          }}
          className={cn(
            "fixed inset-x-0 bottom-0 z-(--z-sheet) flex max-h-[92dvh] flex-col rounded-t-sheet border-t border-border bg-surface text-text shadow-sheet outline-none",
            className,
          )}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <div className="flex justify-center pt-2.5 pb-1">
            <Drawer.Handle className="!h-1.5 !w-10 !rounded-full !bg-border !opacity-100" />
          </div>
          <Header
            title={title}
            description={description}
            headerAction={headerAction}
            hideClose={hideClose}
            onClose={() => onOpenChange(false)}
            Title={({ className: c, children: t }) => (
              <Drawer.Title className={c}>{t}</Drawer.Title>
            )}
            Description={({ className: c, children: d }) => (
              <Drawer.Description className={c}>{d}</Drawer.Description>
            )}
          />
          <Body>{children}</Body>
          <Footer>{footer}</Footer>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function DialogSheet({
  open,
  onOpenChange,
  title,
  description,
  headerAction,
  children,
  footer,
  trigger,
  hideClose,
  dismissible = true,
  className,
  onClickCapture,
}: InnerProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !dismissible) return;
        onOpenChange(next);
      }}
    >
      {trigger ? <Dialog.Trigger render={trigger} /> : null}
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-(--z-sheet) bg-scrim transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Viewport className="fixed inset-0 z-(--z-sheet) flex items-center justify-center p-6">
          <Dialog.Popup
            data-sheet-layer="dialog"
            onClickCapture={onClickCapture}
            className={cn(
              "flex max-h-[min(85dvh,760px)] w-full max-w-[560px] flex-col overflow-hidden rounded-sheet border border-border bg-surface text-text shadow-float outline-none",
              "transition-[transform,opacity] duration-200 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:translate-y-2 data-starting-style:opacity-0",
              className,
            )}
          >
            <Header
              title={title}
              description={description}
              headerAction={headerAction}
              hideClose={hideClose}
              onClose={() => onOpenChange(false)}
              Title={({ className: c, children: t }) => (
                <Dialog.Title className={c}>{t}</Dialog.Title>
              )}
              Description={({ className: c, children: d }) => (
                <Dialog.Description className={c}>{d}</Dialog.Description>
              )}
            />
            <Body>{children}</Body>
            {footer ? <Footer>{footer}</Footer> : <div className="h-2" />}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
