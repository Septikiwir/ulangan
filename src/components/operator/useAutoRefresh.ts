"use client";

import { useEffect, useRef } from "react";

/**
 * Refresh berkala ringan untuk halaman operator: memanggil callback setiap
 * intervalMs, hanya saat tab terlihat, agar status tidak basi.
 */
export function useAutoRefresh(
  callback: (options: { silent: boolean }) => void | Promise<void>,
  intervalMs = 50_000
) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        // Refresh berkala bersifat diam: tanpa indikator loading mencolok.
        void callbackRef.current({ silent: true });
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
}
