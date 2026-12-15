"use client";

import { useEffect, useRef } from "react";

/**
 * Refresh berkala ringan untuk halaman operator: memanggil callback setiap
 * intervalMs, hanya saat tab terlihat, agar status tidak basi.
 */
export function useAutoRefresh(
  callback: () => void | Promise<void>,
  intervalMs = 50_000
) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void callbackRef.current();
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
}
