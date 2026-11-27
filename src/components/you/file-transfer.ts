"use client";

/**
 * Hand a generated file to the user: the share sheet on touch devices that can share files
 * (so it can go to Files, Drive or AirDrop), otherwise a regular download.
 */
export async function saveFile(
  name: string,
  content: string,
  type: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = new Blob([content], { type });
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  if (
    touch &&
    typeof navigator !== "undefined" &&
    "canShare" in navigator &&
    typeof File !== "undefined"
  ) {
    const file = new File([blob], name, { type });
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return "shared";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
      // Fall through to a download when sharing is refused.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}

/** `YYYY-MM-DD` for file names (local date). */
export function fileDate(ts: number = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
