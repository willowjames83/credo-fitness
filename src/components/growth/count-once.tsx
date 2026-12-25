"use client";

import { useEffect } from "react";
import { countOnce, type GrowthEvent } from "@/lib/growth";

/** `countOnce` for server components: put it in a layout or page. Renders nothing. */
export function CountOnce({ event }: { event: GrowthEvent }) {
  useEffect(() => countOnce(event), [event]);
  return null;
}
