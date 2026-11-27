import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge needs to know about Credo's custom font-size scale (text-11 … text-112) or it
 * would treat `text-15` and `text-text-2` as the same group and drop one of them.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["11", "13", "15", "16", "17", "22", "30", "44", "72", "112"],
      radius: ["control", "card", "sheet"],
    },
  },
});

/** Join class names conditionally and resolve Tailwind conflicts (last one wins). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
