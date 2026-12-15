"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Progress bar atas saat perpindahan halaman (navigasi klien).
 *
 * Muncul hanya bila navigasi belum selesai setelah jeda singkat, sehingga
 * perpindahan instan tidak berkedip. Selesai saat pathname berubah;
 * pengaman waktu maksimum mencegah bar menggantung bila navigasi batal.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const timersRef = useRef<number[]>([]);
  const firstRenderRef = useRef(true);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  // Navigasi selesai: pathname berubah.
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    clearTimers();
    setVisible(false);
  }, [pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor = (event.target as HTMLElement | null)?.closest?.("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || anchor.target === "_blank" || anchor.hasAttribute("download")) {
        return;
      }
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      // Tautan ke halaman yang sama (termasuk hanya beda hash) bukan navigasi.
      if (url.pathname === window.location.pathname) return;

      clearTimers();
      // Jeda anti-kedip: navigasi cepat selesai sebelum bar sempat tampil.
      timersRef.current.push(
        window.setTimeout(() => setVisible(true), 150),
        // Pengaman: jangan menggantung selamanya.
        window.setTimeout(() => setVisible(false), 10_000)
      );
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimers();
    };
  }, []);

  if (!visible) return null;
  return (
    <div
      role="progressbar"
      aria-label="Memuat halaman"
      aria-busy="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-1 bg-[#1E4343]/15"
    >
      <div className="nav-progress-bar h-full w-full bg-gradient-to-r from-[#1E4343] via-[#65A30D] to-[#C2E14A]" />
    </div>
  );
}
