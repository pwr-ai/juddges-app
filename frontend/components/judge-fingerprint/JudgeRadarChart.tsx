'use client';

import React, { useMemo } from 'react';
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import type { JudgeProfile, StyleScores } from '@/types/judge-fingerprint';
import { useDimensionLabels } from './dimensionLabels';
import { chartFrameClassName } from '@/components/charts/layout';
import { JUDGE_SERIES, rechartsTheme } from '@/lib/charts/reasoning-palette';

/** Color palette for up to 3 judges — see lib/charts/reasoning-palette.ts */
const JUDGE_COLORS = JUDGE_SERIES;

interface RadarDataPoint {
  dimension: string;
  fullMark: number;
  [judgeName: string]: string | number;
}

interface JudgeRadarChartProps {
  /** One or more judge profiles to render on the same chart */
  profiles: JudgeProfile[];
  /** Chart height in pixels */
  height?: number;
}

export function JudgeRadarChart({ profiles, height = 350 }: JudgeRadarChartProps) {
  const dimensionLabels = useDimensionLabels();

  // Transform profile data into recharts-compatible format
  const chartData: RadarDataPoint[] = useMemo(() => {
    const dimensions: (keyof StyleScores)[] = [
      'textual',
      'deductive',
      'analogical',
      'policy',
      'teleological',
    ];

    return dimensions.map((dim) => {
      const point: RadarDataPoint = {
        dimension: dimensionLabels[dim],
        fullMark: 100,
      };
      for (const profile of profiles) {
        point[profile.judge_name] = profile.style_scores[dim];
      }
      return point;
    });
  }, [profiles, dimensionLabels]);

  if (profiles.length === 0) return null;

  return (
    <div className={chartFrameClassName} style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart cx="50%" cy="50%" outerRadius="70%" data={chartData}>
          <PolarGrid stroke={rechartsTheme.grid} />
          <PolarAngleAxis
            dataKey="dimension"
            tick={{ fill: rechartsTheme.tick, fontSize: 12 }}
          />
          <PolarRadiusAxis
            angle={90}
            domain={[0, 100]}
            tick={{ fill: rechartsTheme.tick, fontSize: 10 }}
            tickCount={5}
            axisLine={false}
          />

          {profiles.map((profile, idx) => (
            <Radar
              key={profile.judge_name}
              name={profile.judge_name}
              dataKey={profile.judge_name}
              stroke={JUDGE_COLORS[idx % JUDGE_COLORS.length]}
              fill={JUDGE_COLORS[idx % JUDGE_COLORS.length]}
              fillOpacity={profiles.length > 1 ? 0.15 : 0.25}
              strokeWidth={1.5}
            />
          ))}

          <Tooltip
            contentStyle={rechartsTheme.tooltip}
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            formatter={(value: any) => [`${value}%`]}
          />

          {/* Only show legend when comparing multiple judges */}
          {profiles.length > 1 && (
            <Legend
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: '13px', paddingTop: '8px' }}
            />
          )}
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

export { JUDGE_COLORS };
export { useDimensionLabels } from './dimensionLabels';
