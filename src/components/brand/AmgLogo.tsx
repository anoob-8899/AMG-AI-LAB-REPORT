"use client";

import React from "react";

interface AmgLogoProps {
  size?: number;
  tint?: "deepTeal" | "originalPlum" | "white";
  className?: string;
}

/**
 * Faithfully redrawn vector emblem of the uploaded AMG Labs logo:
 * - Outer thin vertical oval ring + solid inner vertical oval
 * - Angled white microscope (inclined optical tube, curved C-arm, stage, base)
 * - Symmetrical cupped open hands cradling the microscope at the bottom,
 *   wrists meeting at bottom-center and breaking the lower oval edge.
 */
export function AmgLogo({
  size = 34,
  tint = "deepTeal",
  className = "",
}: AmgLogoProps) {
  const fill =
    tint === "originalPlum"
      ? "#3B2638"
      : tint === "white"
        ? "#FFFFFF"
        : "#123C40";
  const cutout = tint === "white" ? "#123C40" : "#FFFFFF";

  const height = Math.round(size * 1.18);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 100 118"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="AMG Labs Emblem"
      role="img"
    >
      {/* Outer thin vertical oval ring */}
      <ellipse
        cx="50"
        cy="58"
        rx="44"
        ry="52"
        stroke={fill}
        strokeWidth="2.8"
      />

      {/* Inner solid vertical oval */}
      <ellipse cx="50" cy="58" rx="38.5" ry="46.5" fill={fill} />

      {/* Microscope — angled optical tube (top-right to mid-left) */}
      <g transform="rotate(34 50 47)">
        {/* Eyepiece cap */}
        <rect x="44" y="16" width="12" height="4.5" rx="1.2" fill={cutout} />
        {/* Main optical tube */}
        <rect x="45.2" y="21.5" width="9.6" height="31" rx="1.4" fill={cutout} />
        {/* Lower objective nosepiece */}
        <path
          d="M46.5 52.5 H53.5 L52 57.5 H48 Z"
          fill={cutout}
        />
      </g>

      {/* Microscope — curved C-arm sweeping around the right side */}
      <path
        d="M57 42 C72 46, 73 70, 52 75 C44 77, 36 74, 33 68 L39.5 64.5 C42 68.5, 47 70, 52 68.5 C63.5 65, 63 51.5, 53.5 48 Z"
        fill={cutout}
      />

      {/* Microscope — specimen stage bar under objective */}
      <rect x="33" y="61" width="16" height="3.2" rx="1.4" fill={cutout} />

      {/* Microscope — horizontal base pedestal */}
      <path
        d="M36 79.5 C36 77.5, 38 76.5, 41 76.5 H59 C62 76.5, 64 77.5, 64 79.5 C64 81.2, 62.5 82.2, 60 82.2 H40 C37.5 82.2, 36 81.2, 36 79.5 Z"
        fill={cutout}
      />

      {/* Cupped Left Hand cradling microscope from bottom-left */}
      <path
        d="M27.5 76.5 C24.5 79.5, 23.5 86.5, 27.5 92.5 C31.5 98, 39.5 100.5, 44.5 104.5 L44.5 113.5 H48.2 V102 C48.2 98.5, 45 96, 40.5 93.5 C35 90.5, 31.5 86.5, 31.2 80.5 C31 77.5, 29.5 75, 27.5 76.5 Z"
        fill={cutout}
      />
      {/* Left inner finger accent */}
      <path
        d="M33.5 82.5 C33.5 87.5, 37.5 91.5, 43.5 93.5 C40.5 90, 38 86.5, 36.8 82.2 C36 80, 33.5 80.2, 33.5 82.5 Z"
        fill={cutout}
      />

      {/* Cupped Right Hand cradling microscope from bottom-right */}
      <path
        d="M72.5 76.5 C75.5 79.5, 76.5 86.5, 72.5 92.5 C68.5 98, 60.5 100.5, 55.5 104.5 L55.5 113.5 H51.8 V102 C51.8 98.5, 55 96, 59.5 93.5 C65 90.5, 68.5 86.5, 68.8 80.5 C69 77.5, 70.5 75, 72.5 76.5 Z"
        fill={cutout}
      />
      {/* Right inner finger accent */}
      <path
        d="M66.5 82.5 C66.5 87.5, 62.5 91.5, 56.5 93.5 C59.5 90, 62 86.5, 63.2 82.2 C64 80, 66.5 80.2, 66.5 82.5 Z"
        fill={cutout}
      />
    </svg>
  );
}
