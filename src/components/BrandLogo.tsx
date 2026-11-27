import React from "react";

interface BrandLogoProps {
  /**
   * - "mark": 2D Hexagon LD logo only (no text) — for compact slots, icons, avatars
   * - "horizontal": 2D Hexagon LD logo + LOCALDRAW & subtitle side-by-side — for navbars & sidebars
   * - "stacked": 2D Hexagon LD logo on top + LOCALDRAW & full subtitle centered — for hero/footer centerpiece
   */
  variant?: "mark" | "horizontal" | "stacked";
  size?: "sm" | "md" | "lg" | "xl";
  showSubtitle?: boolean;
  className?: string;
}

export function BrandLogoMark({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <svg
       xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      fill="none"
      className={`shrink-0 select-none ${className}`}
      aria-label="LOCALDRAW 2D Logo"
    >
      {/* Outer Dark Charcoal Hexagon with subtle rim */}
      <polygon
        points="50,3 91,26.5 91,73.5 50,97 9,73.5 9,26.5"
        fill="#23272F"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
      />
      {/* Inner Crisp White Hexagon */}
      <polygon
        points="50,12.5 82.5,31.2 82.5,68.8 50,87.5 17.5,68.8 17.5,31.2"
        fill="#FFFFFF"
      />
      {/* Geometric 'L' */}
      <path d="M31 28 H39.5 V62.5 H51 V71 H31 V28 Z" fill="#23272F" />
      {/* Geometric 'D' nested with stencil gap */}
      <path
        d="M43 28 H54.5 C67.5 28 76.5 37 76.5 49.5 C76.5 62 67.5 71 54.5 71 H54 V62.5 H54.5 C62.5 62.5 68 57.2 68 49.5 C68 41.8 62.5 36.5 54.5 36.5 H51 V59 H43 V28 Z"
        fill="#23272F"
      />
      {/* White halo cut across D arc */}
      <path
        d="M56 52.5 L76.5 36.5"
        stroke="#FFFFFF"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      {/* Orange Node Connector Line */}
      <path
        d="M44 47.5 Q50 51.5 56 52.5 L76.5 36.5"
        stroke="#E05330"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Center Node inside D */}
      <circle cx="56" cy="52.5" r="5" fill="#E05330" />
      {/* Outer Top-Right Node */}
      <circle
        cx="76.5"
        cy="36.5"
        r="4.8"
        fill="#E05330"
        stroke="#FFFFFF"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function BrandLogo({
  variant = "horizontal",
  size = "md",
  showSubtitle = true,
  className = "",
}: BrandLogoProps) {
  const markSizes = {
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-12 h-12",
    xl: "w-20 h-20",
  };

  if (variant === "mark") {
    return <BrandLogoMark className={`${markSizes[size]} ${className}`} />;
  }

  if (variant === "stacked") {
    return (
      <div
        className={`inline-flex flex-col items-center text-center select-none ${className}`}
      >
        <div className="relative">
          <div
            className="absolute inset-0 rounded-full blur-2xl opacity-35 pointer-events-none"
            style={{
              background:
                "radial-gradient(circle, rgba(234,88,12,0.75) 0%, transparent 70%)",
            }}
          />
          <BrandLogoMark className={`${markSizes[size === "md" ? "xl" : size]} relative z-10 drop-shadow-lg`} />
        </div>

        <div className="mt-3.5 space-y-1">
          <div className="font-black tracking-[0.16em] text-xl sm:text-2xl text-white uppercase leading-none">
            LOCAL<span className="text-[#EA580C]">DRAW</span>
          </div>
          {showSubtitle && (
            <div className="font-mono text-[10px] sm:text-[11px] font-semibold tracking-[0.18em] text-zinc-400 uppercase">
              PRECISION RAFFLE &amp; LUCKY DRAW ENGINE
            </div>
          )}
        </div>
      </div>
    );
  }

  // Default: "horizontal"
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <BrandLogoMark className={markSizes[size]} />
      <div className="flex flex-col justify-center">
        <div className="flex items-center gap-2">
          <span
            className={`font-black tracking-[0.12em] text-white uppercase leading-none ${
              size === "sm"
                ? "text-sm"
                : size === "lg"
                ? "text-lg"
                : "text-base"
            }`}
          >
            LOCAL<span className="text-[#EA580C]">DRAW</span>
          </span>
        </div>
        {showSubtitle && (
          <span
            className={`font-mono font-semibold tracking-[0.12em] text-zinc-400 uppercase mt-1 leading-none ${
              size === "sm" ? "text-[8.5px]" : "text-[9.5px]"
            }`}
          >
            PRECISION RAFFLE &amp; LUCKY DRAW ENGINE
          </span>
        )}
      </div>
    </div>
  );
}
