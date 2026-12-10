"use client";

import React from "react";
import { clsx } from "clsx";
import { BekaMascot, type MascotVariant } from "@/components/student/BekaMascot";

export type HeroCardTone = "level" | "class" | "exam" | "waiting" | "rest";

const TONE_STYLES: Record<
  HeroCardTone,
  {
    bg: string;
    disc: string;
    eyebrowText: string;
    dot: string;
    desc: string;
    sparkle: string;
    barActive: string;
  }
> = {
  level: {
    bg: "radial-gradient(ellipse at 90% 100%, #f6bd57 0%, transparent 69%), linear-gradient(120deg, #bd4c27 0%, #d96c31 48%, #f18e3f 100%)",
    disc: "bg-[#ffdf9c]/20",
    eyebrowText: "text-[#fff4d9]",
    dot: "bg-[#ffe7a7] shadow-[0_0_0_4px_rgba(255,243,218,0.18)]",
    desc: "text-[#fff2d9]",
    sparkle: "text-[#fff7c3]",
    barActive: "bg-[#fff2c5]",
  },
  class: {
    bg: "radial-gradient(ellipse at 93% 100%, #87a84b 0%, transparent 73%), linear-gradient(115deg, #203e3a 0%, #34574b 53%, #567a4b 100%)",
    disc: "bg-[#e2f3a5]/15",
    eyebrowText: "text-[#fff4d9]",
    dot: "bg-[#d7ee85] shadow-[0_0_0_4px_rgba(215,238,133,0.18)]",
    desc: "text-[#e7efd4]",
    sparkle: "text-[#e7f2b0]",
    barActive: "bg-[#d1ec82]",
  },
  exam: {
    bg: "radial-gradient(ellipse at 90% 100%, rgba(194,225,74,0.38) 0%, transparent 69%), linear-gradient(120deg, #27181D 0%, #382429 52%, #52363E 100%)",
    disc: "bg-[#C2E14A]/15",
    eyebrowText: "text-[#F3F8D6]",
    dot: "bg-[#C2E14A] shadow-[0_0_0_4px_rgba(194,225,74,0.20)]",
    desc: "text-[#EAE2E4]",
    sparkle: "text-[#E6F79B]",
    barActive: "bg-[#C2E14A]",
  },
  waiting: {
    bg: "radial-gradient(ellipse at 90% 100%, rgba(241,155,67,0.40) 0%, transparent 69%), linear-gradient(120deg, #1A3138 0%, #24474E 54%, #386568 100%)",
    disc: "bg-[#FFE7A7]/15",
    eyebrowText: "text-[#FFF4D9]",
    dot: "bg-[#F19B43] shadow-[0_0_0_4px_rgba(241,155,67,0.20)]",
    desc: "text-[#DFECEB]",
    sparkle: "text-[#FFF0BD]",
    barActive: "bg-[#F19B43]",
  },
  rest: {
    bg: "radial-gradient(ellipse at 90% 100%, rgba(206,182,236,0.34) 0%, transparent 70%), linear-gradient(120deg, #3D3338 0%, #53464D 54%, #6C5E64 100%)",
    disc: "bg-[#CEB6EC]/15",
    eyebrowText: "text-[#F3EBFC]",
    dot: "bg-[#CEB6EC] shadow-[0_0_0_4px_rgba(206,182,236,0.20)]",
    desc: "text-[#E9E2EA]",
    sparkle: "text-[#EDE0FC]",
    barActive: "bg-[#CEB6EC]",
  },
};

export function MascotHeroCard({
  tone,
  mascot,
  eyebrow,
  title,
  description,
  extraInfo,
  stepProgress,
}: {
  tone: HeroCardTone;
  mascot: MascotVariant;
  eyebrow: string;
  title: string;
  description: string;
  extraInfo?: React.ReactNode;
  stepProgress?: { total: number; current: number; label: string };
}) {
  const palette = TONE_STYLES[tone];

  return (
    <section
      data-testid={`mascot-hero-${tone}`}
      style={{ background: palette.bg }}
      className="relative isolate flex min-h-[196px] items-start overflow-hidden rounded-[25px] p-[22px_20px] text-[#fff9e9] shadow-[0_10px_24px_rgba(51,48,33,0.08)] sm:min-h-[246px] sm:rounded-[32px] sm:p-[28px_32px]"
    >
      {/* Minimalist decorative soft ambient disc */}
      <span
        aria-hidden="true"
        className={clsx(
          "pointer-events-none absolute -bottom-[166px] -right-[35px] -z-20 h-[270px] w-[270px] -rotate-12 rounded-full sm:-bottom-[270px] sm:-right-[43px] sm:h-[420px] sm:w-[420px]",
          palette.disc
        )}
      />

      {/* Minimalist sparkle accents */}
      <span
        aria-hidden="true"
        className={clsx(
          "pointer-events-none absolute right-[17%] top-[17%] z-0 -rotate-12 select-none text-[16px] opacity-60 sm:right-[19%] sm:top-[15%] sm:text-[22px]",
          palette.sparkle
        )}
      >
        ✦
      </span>
      <span
        aria-hidden="true"
        className={clsx(
          "pointer-events-none absolute right-[4%] top-[35%] z-0 select-none text-[12px] opacity-50 sm:text-[13px]",
          palette.sparkle
        )}
      >
        ✦
      </span>

      {/* Left Column: Typography Hierarchy (Zero buttons inside hero card!) */}
      <div className="relative z-[2] max-w-[60%] pt-0.5 sm:max-w-[53%]">
        <div
          className={clsx(
            "mb-3 flex items-center gap-2 text-[10px] font-extrabold tracking-[0.06em] uppercase whitespace-nowrap sm:mb-4 sm:text-[12px]",
            palette.eyebrowText
          )}
        >
          <span
            aria-hidden="true"
            className={clsx("h-2 w-2 shrink-0 rounded-full", palette.dot)}
          />
          <span className="truncate">{eyebrow}</span>
        </div>

        <h2 className="m-0 text-[clamp(23px,6.4vw,42px)] font-extrabold leading-[1.04] tracking-[-0.04em] text-white [text-wrap:balance]">
          {title}
        </h2>

        <p
          className={clsx(
            "mt-2.5 max-w-[188px] text-[12.5px] leading-[1.48] sm:max-w-[300px] sm:text-[15.5px]",
            palette.desc
          )}
        >
          {description}
        </p>

        {extraInfo ? <div className="mt-2.5">{extraInfo}</div> : null}

        {stepProgress ? (
          <div
            role="img"
            aria-label={stepProgress.label}
            className="mt-4 flex items-center gap-1.5 sm:mt-5"
          >
            {Array.from({ length: stepProgress.total }).map((_, idx) => {
              const active = idx + 1 === stepProgress.current;
              return (
                <span
                  key={idx}
                  className={clsx(
                    "h-[5px] rounded-full transition-all",
                    active
                      ? clsx("w-[40px] sm:w-[44px]", palette.barActive)
                      : "w-[24px] bg-white/30"
                  )}
                />
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Right Column: Seamless Integrated Animated Beka Mascot */}
      <div className="pointer-events-none absolute -bottom-[18px] -right-[36px] z-[1] w-[60%] select-none drop-shadow-[0_8px_14px_rgba(26,16,5,0.12)] sm:-bottom-[34px] sm:-right-[10px] sm:w-[47%]">
        <BekaMascot variant={mascot} />
      </div>
    </section>
  );
}
