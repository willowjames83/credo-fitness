"use client";

import type { ShareSnapshot } from "@/domain/coach";

/** Browser client for share links. Resolves to results; never throws for expected failures. */

export type ShareLinkResult =
  | { ok: true; code: string; url: string }
  | {
      ok: false;
      code: "unauthorized" | "accounts_disabled" | "payment_required" | "offline" | "error";
      message: string;
    };

export async function createShareLink(snapshot: ShareSnapshot): Promise<ShareLinkResult> {
  if (navigator.onLine === false)
    return { ok: false, code: "offline", message: "You're offline. Links need a connection." };
  try {
    const res = await fetch("/api/share", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      code?: string;
      url?: string;
      error?: string;
      message?: string;
    };
    if (res.ok && body.code && body.url) return { ok: true, code: body.code, url: body.url };
    if (res.status === 401)
      return { ok: false, code: "unauthorized", message: "Sign in to create a link." };
    // Share links are a Pro feature: the sheet shows the upgrade prompt, not an error.
    if (res.status === 402)
      return {
        ok: false,
        code: "payment_required",
        message: body.message ?? "Share links are part of Credo Pro.",
      };
    if (body.error === "accounts_disabled") {
      return {
        ok: false,
        code: "accounts_disabled",
        message: "Links need an account, and this server has no accounts.",
      };
    }
    return {
      ok: false,
      code: "error",
      message: body.message ?? "Couldn't create a link. Try again.",
    };
  } catch {
    return { ok: false, code: "error", message: "Couldn't reach Credo. Try again." };
  }
}

export interface SharedLink {
  code: string;
  kind: "workout" | "program";
  title: string;
  createdAt: number;
  viewCount: number;
  url: string;
}

export async function fetchSharedLinks(): Promise<
  { ok: true; shares: SharedLink[] } | { ok: false; code: number }
> {
  try {
    const res = await fetch("/api/share", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return { ok: false, code: res.status };
    return { ok: true, ...((await res.json()) as { shares: SharedLink[] }) };
  } catch {
    return { ok: false, code: 0 };
  }
}

export async function revokeSharedLink(code: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/share/${encodeURIComponent(code)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    return res.status === 204 || res.status === 404;
  } catch {
    return false;
  }
}
