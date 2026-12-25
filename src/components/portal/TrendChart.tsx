"use client";

import React from "react";

export interface TrendPoint {
  date: string;
  value: number;
  reportCode: string;
}

interface TrendChartProps {
  testName: string;
  unit: string;
  methodology: string;
  refMin?: number;
  refMax?: number;
  points: TrendPoint[];
}

/**
 * Restrained clinical SVG line chart with muted teal accents.
 * Only rendered when test identity, units, and methodology match across reports.
 */
export function TrendChart({
  testName,
  unit,
  methodology,
  refMin,
  refMax,
  points,
}: TrendChartProps) {
  if (points.length < 2) {
    return (
      <div className="amg-card p-4 text-[12px] text-[#64736F]">
        At least two compatible historical measurements (matching test, unit, and methodology) are required to chart a trend for {testName}.
      </div>
    );
  }

  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const values = sorted.map((p) => p.value);
  const minVal = Math.min(...values, refMin ?? Infinity);
  const maxVal = Math.max(...values, refMax ?? -Infinity);
  const pad = Math.max(0.1, (maxVal - minVal) * 0.25);
  const yMin = Math.max(0, minVal - pad);
  const yMax = maxVal + pad;

  const W = 320;
  const H = 148;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (i: number) =>
    padL + (i / Math.max(1, sorted.length - 1)) * plotW;
  const yFor = (v: number) =>
    padT + plotH - ((v - yMin) / Math.max(0.01, yMax - yMin)) * plotH;

  const polyline = sorted.map((p, i) => `${xFor(i)},${yFor(p.value)}`).join(" ");

  return (
    <div className="amg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-semibold text-[#202928]">{testName}</h3>
          <p className="text-[11px] text-[#64736F]">
            Unit: {unit} &middot; Method: {methodology}
          </p>
        </div>
        <span className="rounded bg-[#E5EEEB] px-2 py-0.5 text-[10.5px] font-medium text-[#2A736A]">
          Compatible series
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 w-full overflow-visible"
        role="img"
        aria-label={`${testName} trend chart`}
      >
        {/* Reference range band if bounded */}
        {refMin !== undefined && refMax !== undefined && (
          <rect
            x={padL}
            y={yFor(refMax)}
            width={plotW}
            height={Math.max(4, yFor(refMin) - yFor(refMax))}
            fill="#E5EEEB"
            opacity="0.7"
          />
        )}

        {/* Horizontal gridlines */}
        {[yMin, (yMin + yMax) / 2, yMax].map((tick, idx) => (
          <g key={idx}>
            <line
              x1={padL}
              y1={yFor(tick)}
              x2={W - padR}
              y2={yFor(tick)}
              stroke="#E6EAE8"
              strokeWidth="1"
            />
            <text
              x={padL - 6}
              y={yFor(tick) + 3}
              textAnchor="end"
              fill="#869490"
              fontSize="9"
            >
              {tick.toFixed(1)}
            </text>
          </g>
        ))}

        {/* Teal Trend Line */}
        <polyline
          fill="none"
          stroke="#388E83"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />

        {/* Data Points */}
        {sorted.map((p, i) => {
          const cx = xFor(i);
          const cy = yFor(p.value);
          return (
            <g key={p.reportCode}>
              <circle
                cx={cx}
                cy={cy}
                r="4"
                fill="#123C40"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              <text
                x={cx}
                y={cy - 8}
                textAnchor="middle"
                fill="#202928"
                fontSize="9.5"
                fontWeight="600"
              >
                {p.value}
              </text>
              <text
                x={cx}
                y={H - 8}
                textAnchor="middle"
                fill="#64736F"
                fontSize="9"
              >
                {p.date.slice(5)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
