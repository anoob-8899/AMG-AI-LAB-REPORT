"use client";

import React from "react";

interface AvatarPortraitProps {
  name: string;
  initials: string;
  variant?: "card" | "circle";
  size?: number;
  tone?: "patient" | "staff";
  className?: string;
}

/**
 * Clean, calm clinical portrait placeholder matching the Medivista aesthetic
 * (no cartoonish avatars, no neon colors, no external broken image URLs).
 */
export function AvatarPortrait({
  name,
  initials,
  variant = "circle",
  size = 36,
  tone = "patient",
  className = "",
}: AvatarPortraitProps) {
  if (variant === "card") {
    return (
      <div
        className={`relative flex shrink-0 flex-col items-center justify-end overflow-hidden rounded-[10px] border border-[#DFE6E4] bg-gradient-to-b from-[#E7ECEB] to-[#D4DFDD] ${className}`}
        style={{ width: 124, height: 138 }}
        aria-label={name}
      >
        {/* Subtle clinical studio silhouette + monogram */}
        <svg
          viewBox="0 0 124 138"
          className="h-full w-full"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect width="124" height="138" fill="#E3EAE8" />
          {/* Soft studio shoulder & head silhouette */}
          <circle cx="62" cy="52" r="24" fill="#B9CBC7" />
          <path
            d="M22 138 C22 106, 39 92, 62 92 C85 92, 102 106, 102 138 Z"
            fill="#9EB8B3"
          />
          {/* Subtle collar */}
          <path
            d="M49 94 L62 110 L75 94"
            stroke="#E3EAE8"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text
            x="62"
            y="58"
            textAnchor="middle"
            fill="#123C40"
            fontSize="17"
            fontWeight="600"
            fontFamily="Inter, system-ui, sans-serif"
            letterSpacing="0.04em"
          >
            {initials}
          </text>
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.36)),
        backgroundColor: tone === "staff" ? "#123C40" : "#DCE7E4",
        color: tone === "staff" ? "#FFFFFF" : "#123C40",
      }}
      aria-label={name}
    >
      {initials}
    </div>
  );
}
