"use client";

import React, { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";

export type MascotVariant = "tidy" | "prep" | "exam" | "read" | "rest";

const MASCOT_META: Record<MascotVariant, { src: string; alt: string }> = {
  tidy: {
    src: "/mascots/beka-tidy.svg",
    alt: "Beka, bekantan lucu, merapikan dan menyusun buku",
  },
  prep: {
    src: "/mascots/beka-prep.svg",
    alt: "Beka, bekantan lucu, mempersiapkan buku dan alat tulis",
  },
  exam: {
    src: "/mascots/beka-exam.svg",
    alt: "Beka, bekantan lucu, mengerjakan ulangan menggunakan pensil",
  },
  read: {
    src: "/mascots/beka-read.svg",
    alt: "Beka, bekantan lucu, membaca buku dengan santai",
  },
  rest: {
    src: "/mascots/beka-rest.svg",
    alt: "Beka, bekantan lucu, beristirahat dengan ekspresi santai",
  },
};

// Module-level memory cache & in-flight deduplication so navigating views never re-fetches
const svgMemoryCache = new Map<MascotVariant, string>();
const svgInflightCache = new Map<MascotVariant, Promise<string | null>>();

async function loadSvgMarkup(variant: MascotVariant): Promise<string | null> {
  const cached = svgMemoryCache.get(variant);
  if (cached) return cached;

  const inflight = svgInflightCache.get(variant);
  if (inflight) return inflight;

  const task = fetch(MASCOT_META[variant].src, { cache: "force-cache" })
    .then(async (res) => {
      if (!res.ok) return null;
      const text = await res.text();
      if (!text.includes("<svg")) return null;
      // Defensive strip of any unexpected script blocks
      const clean = text.replace(/<script[\s\S]*?<\/script>/gi, "");
      svgMemoryCache.set(variant, clean);
      return clean;
    })
    .catch(() => null)
    .finally(() => {
      svgInflightCache.delete(variant);
    });

  svgInflightCache.set(variant, task);
  return task;
}

export function BekaMascot({
  variant,
  className,
}: {
  variant: MascotVariant;
  className?: string;
}) {
  const meta = MASCOT_META[variant];
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [svgMarkup, setSvgMarkup] = useState<string | null>(
    () => svgMemoryCache.get(variant) ?? null
  );
  const [imgFailed, setImgFailed] = useState(false);
  const [inViewport, setInViewport] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    setImgFailed(false);
    const cached = svgMemoryCache.get(variant);
    if (cached) {
      setSvgMarkup(cached);
      return;
    }
    let cancelled = false;
    loadSvgMarkup(variant).then((markup) => {
      if (!cancelled && markup) {
        setSvgMarkup(markup);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [variant]);

  // Pause CSS animations when mascot leaves viewport or browser tab is backgrounded
  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncVisibility = () => {
      setTabVisible(document.visibilityState !== "hidden");
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);

    const el = hostRef.current;
    let observer: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setInViewport(entry.isIntersecting);
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(el);
    }

    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
      observer?.disconnect();
    };
  }, []);

  if (imgFailed && !svgMarkup) {
    return null;
  }

  const paused = !inViewport || !tabVisible;

  return (
    <div
      ref={hostRef}
      data-testid={`beka-mascot-${variant}`}
      data-paused={paused ? "true" : "false"}
      className={clsx("beka-mascot-host", className)}
      aria-label={meta.alt}
    >
      {svgMarkup ? (
        <div
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={meta.src}
          alt={meta.alt}
          width={510}
          height={380}
          decoding="async"
          onError={() => setImgFailed(true)}
          className="block h-auto w-full select-none"
        />
      )}
    </div>
  );
}
