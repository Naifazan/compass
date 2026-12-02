import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  AreaChart,
  Area,
  Legend,
} from 'recharts';
import { BarChart3, TrendingUp, Calendar, Filter } from 'lucide-react';
import { PipelineItem } from '../types/ngo';
import { HelpTooltip } from './HelpTooltip';

interface PipelineStageChartProps {
  pipeline: PipelineItem[];
}

const STAGES: PipelineItem['stage'][] = [
  'Discovery',
  'Eligibility Review',
  'Drafting',
  'Internal Review',
  'Submitted',
];

const STAGE_COLORS: Record<PipelineItem['stage'], string> = {
  Discovery: '#0284c7', // Sky-600
  'Eligibility Review': '#0d9488', // Teal-600
  Drafting: '#059669', // Emerald-600
  'Internal Review': '#d97706', // Amber-600
  Submitted: '#4f46e5', // Indigo-600
};

function parseDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  // Check DD/MM/YYYY
  const parts = dateStr.split('/');
  if (parts.length === 3) {
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[2], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

export const PipelineStageChart: React.FC<PipelineStageChartProps> = ({ pipeline }) => {
  const [viewMode, setViewMode] = useState<'stageBar' | 'timelineArea'>('stageBar');

  // Filter items from the last 30 days
  const now = useMemo(() => new Date(), []);
  const thirtyDaysAgo = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d;
  }, []);

  const recentGrants = useMemo(() => {
    return pipeline.filter((item) => {
      const addedDate = parseDate(item.addedAt);
      return addedDate >= thirtyDaysAgo;
    });
  }, [pipeline, thirtyDaysAgo]);

  // Stage counts for recent grants
  const stageData = useMemo(() => {
    const counts: Record<PipelineItem['stage'], { count: number; totalMax: number }> = {
      Discovery: { count: 0, totalMax: 0 },
      'Eligibility Review': { count: 0, totalMax: 0 },
      Drafting: { count: 0, totalMax: 0 },
      'Internal Review': { count: 0, totalMax: 0 },
      Submitted: { count: 0, totalMax: 0 },
    };

    recentGrants.forEach((item) => {
      if (counts[item.stage]) {
        counts[item.stage].count += 1;
        counts[item.stage].totalMax += item.maxGrant || 0;
      }
    });

    return STAGES.map((stage) => ({
      stage,
      count: counts[stage].count,
      totalMaxValue: counts[stage].totalMax,
      color: STAGE_COLORS[stage],
    }));
  }, [recentGrants]);

  // 30-day timeline grouped into 6 5-day intervals
  const timelineData = useMemo(() => {
    const intervals: Array<{
      label: string;
      startDate: Date;
      endDate: Date;
      Discovery: number;
      'Eligibility Review': number;
      Drafting: number;
      'Internal Review': number;
      Submitted: number;
      total: number;
    }> = [];

    for (let i = 5; i >= 0; i--) {
      const start = new Date(now);
      start.setDate(now.getDate() - (i + 1) * 5);
      const end = new Date(now);
      end.setDate(now.getDate() - i * 5);

      const label = `${start.getDate()}/${start.getMonth() + 1} - ${end.getDate()}/${end.getMonth() + 1}`;
      intervals.push({
        label,
        startDate: start,
        endDate: end,
        Discovery: 0,
        'Eligibility Review': 0,
        Drafting: 0,
        'Internal Review': 0,
        Submitted: 0,
        total: 0,
      });
    }

    recentGrants.forEach((item) => {
      const added = parseDate(item.addedAt);
      for (const interval of intervals) {
        if (added >= interval.startDate && added <= interval.endDate) {
          if (interval[item.stage] !== undefined) {
            interval[item.stage] += 1;
            interval.total += 1;
          }
          break;
        }
      }
    });

    return intervals;
  }, [recentGrants, now]);

  const totalRecent = recentGrants.length;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-800" />
              Pipeline Stage Distribution (Last 30 Days)
            </h2>
            <HelpTooltip
              label="Pipeline 30-Day Chart"
              text="Visualizes grant opportunities added and moved through workflow stages over the last 30 days using interactive Recharts analytics."
            />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {totalRecent} {totalRecent === 1 ? 'grant' : 'grants'} active in the pipeline over the past 30 days across 5 workflow stages.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('stageBar')}
              className={`px-3 py-1 font-medium rounded transition-colors inline-flex items-center gap-1.5 ${
                viewMode === 'stageBar'
                  ? 'bg-white text-emerald-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Stage Count
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timelineArea')}
              className={`px-3 py-1 font-medium rounded transition-colors inline-flex items-center gap-1.5 ${
                viewMode === 'timelineArea'
                  ? 'bg-white text-emerald-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" /> 30-Day Trend
            </button>
          </div>
        </div>
      </div>

      {recentGrants.length === 0 ? (
        <div className="py-10 text-center space-y-2">
          <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-xs text-slate-600">No grant pipeline activity recorded in the last 30 days.</p>
          <p className="text-[11px] text-slate-400">Save grant opportunities from Search to track stage velocity.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {viewMode === 'stageBar' ? (
                <BarChart data={stageData} margin={{ top: 15, right: 20, left: -10, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="stage"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const data = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white rounded-md p-3 text-xs shadow-xl border border-slate-700 space-y-1">
                          <div className="font-semibold text-emerald-400">{data.stage}</div>
                          <div className="flex items-center justify-between gap-4 font-mono text-[11px]">
                            <span className="text-slate-300">Grants in Stage:</span>
                            <span className="font-bold text-white">{data.count}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 font-mono text-[11px]">
                            <span className="text-slate-300">Total Max Ask:</span>
                            <span className="text-emerald-300">${(data.totalMaxValue / 1000).toLocaleString()}k</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {stageData.map((entry) => (
                      <Cell key={`cell-${entry.stage}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              ) : (
                <AreaChart data={timelineData} margin={{ top: 15, right: 20, left: -10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      return (
                        <div className="bg-slate-900 text-white rounded-md p-3 text-xs shadow-xl border border-slate-700 space-y-1 min-w-[160px]">
                          <div className="font-semibold text-slate-200 border-b border-slate-700 pb-1">{label}</div>
                          {payload.map((p) => (
                            <div key={p.name} className="flex items-center justify-between gap-3 text-[11px] font-mono">
                              <span style={{ color: p.color }}>{p.name}:</span>
                              <span className="font-bold text-white">{p.value}</span>
                            </div>
                          ))}
                        </div>
                      );
                    }}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Area type="monotone" dataKey="Discovery" stackId="1" stroke={STAGE_COLORS.Discovery} fill={STAGE_COLORS.Discovery} fillOpacity={0.6} />
                  <Area type="monotone" dataKey="Eligibility Review" stackId="1" stroke={STAGE_COLORS['Eligibility Review']} fill={STAGE_COLORS['Eligibility Review']} fillOpacity={0.6} />
                  <Area type="monotone" dataKey="Drafting" stackId="1" stroke={STAGE_COLORS.Drafting} fill={STAGE_COLORS.Drafting} fillOpacity={0.6} />
                  <Area type="monotone" dataKey="Internal Review" stackId="1" stroke={STAGE_COLORS['Internal Review']} fill={STAGE_COLORS['Internal Review']} fillOpacity={0.6} />
                  <Area type="monotone" dataKey="Submitted" stackId="1" stroke={STAGE_COLORS.Submitted} fill={STAGE_COLORS.Submitted} fillOpacity={0.6} />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>

          {/* Quick Stage Metric Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
            {stageData.map((s) => (
              <div
                key={s.stage}
                className="p-2.5 rounded-md border border-slate-100 bg-slate-50/70 flex flex-col justify-between"
              >
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  <span className="text-[11px] font-medium text-slate-600 truncate">{s.stage}</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-base font-bold font-mono text-slate-900">{s.count}</span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {totalRecent > 0 ? `${Math.round((s.count / totalRecent) * 100)}%` : '0%'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
