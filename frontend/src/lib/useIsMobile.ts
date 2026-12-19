"use client";

import { useEffect, useState } from "react";

/** SSR-safe mobile breakpoint hook (defaults to false = desktop). */
export function useIsMobile(maxWidthPx = 767): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(false);

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${maxWidthPx}px)`);
    const update = () => setIsMobile(mq.matches);
    const timer = setTimeout(update, 0);
    mq.addEventListener("change", update);
    return () => {
      clearTimeout(timer);
      mq.removeEventListener("change", update);
    };
  }, [maxWidthPx]);

  return isMobile;
}
