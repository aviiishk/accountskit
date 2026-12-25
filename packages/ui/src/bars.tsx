'use client';
/* Adapted from the EvilCharts bar chart (https://evilcharts.com, MIT, see THIRD-PARTY-NOTICES.md): its composition of
   Recharts parts, the one-time growth of each bar measured from when the chart appeared, and the full-height hover
   area. Growth is a CSS animation here, so a bar can never stay hidden because a script did not arrive. Colours, type and motion come from AccountsKit's tokens; zoom, glow, patterns and themes were left out. */
import { useState } from 'react';
import {
  Bar as RechartsBar,
  BarChart,
  CartesianGrid,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { colors, motion } from '@accountskit/design-tokens';
import type { Bar } from './charts.tsx';

const SPREAD = 0.12; // all bars have started within this many seconds, however many there are

interface Shape {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  index?: number;
}
function GrowingBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  index = 0,
  count,
  since,
  active,
}: Shape & {
  count: number;
  since: number;
  active?: boolean;
}) {
  if (height <= 0) return null;
  const bar = (
    <Rectangle
      x={x}
      y={y}
      width={width}
      height={height}
      radius={[Math.min(4, width / 2), Math.min(4, width / 2), 0, 0]}
      fill={active ? colors['primary-pressed'] : colors.primary}
    />
  );
  // Recharts makes new bars on every hover, so growth is measured from when the chart appeared and plays once.
  const delay = (index / count) * SPREAD - (Date.now() - since) / 1000;
  if (active || delay < -motion.slow) return bar;
  return (
    <g className="ak-grow-up" style={{ animationDelay: `${delay}s` }}>
      {bar}
    </g>
  );
}

export default function Bars({ name, unit, data }: { name: string; unit: [string, string]; data: Bar[] }) {
  const [since] = useState(() => Date.now());
  const shared = { count: data.length, since };
  const tick = { fill: colors.muted, fontSize: 12 };
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        accessibilityLayer
        title={name}
        margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
        barCategoryGap={data.length > 20 ? '20%' : '32%'}
      >
        <CartesianGrid vertical={false} stroke={colors.hairline} />
        <XAxis
          dataKey="label"
          tick={tick}
          tickLine={false}
          axisLine={{ stroke: colors.hairline }}
          tickMargin={8}
          minTickGap={28}
        />
        <YAxis
          tick={tick}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          width="auto"
          tickCount={4}
          domain={[0, 'auto']}
        />
        <Tooltip
          cursor={{ fill: colors['surface-sunken'] }}
          isAnimationActive={false}
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as Bar | undefined;
            return active && d ? (
              <div className="rounded-sm border border-hairline bg-canvas px-3.5 py-2.5 text-sm shadow-pop">
                <p className="text-caption text-muted">{d.title}</p>
                <p className="mt-0.5 font-semibold text-ink">
                  <span className="tnum">{d.value.toLocaleString('en-IN')}</span>{' '}
                  {unit[d.value === 1 ? 0 : 1]}
                </p>
              </div>
            ) : null;
          }}
        />
        <RechartsBar
          dataKey="value"
          maxBarSize={44}
          isAnimationActive={false}
          shape={(p: Shape) => <GrowingBar {...p} {...shared} />}
          activeBar={(p: Shape) => <GrowingBar {...p} {...shared} active />}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
