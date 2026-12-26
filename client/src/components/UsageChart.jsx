import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { formatDateTime } from '../lib/format';

export function UsageChart({ history = [], quotaBytes = 15 * 1024 * 1024 }) {
  const quotaMB = Number((quotaBytes / (1024 * 1024)).toFixed(2));

  const data = history.map((pt, idx) => ({
    label: new Date(pt.recordedAt).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }),
    fullTime: formatDateTime(pt.recordedAt),
    usedMB: Number((Number(pt.usedBytes) / (1024 * 1024)).toFixed(3)),
    logicalMB: Number((Number(pt.logicalBytes || pt.usedBytes) / (1024 * 1024)).toFixed(3)),
    reason: pt.reason,
    idx,
  }));

  const maxData = data.reduce((m, d) => Math.max(m, d.usedMB, d.logicalMB), 0);
  const yMax = Math.max(quotaMB, Math.ceil(maxData + 1));

  return (
    <div className="card-surface p-5 flex flex-col">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">Storage Usage Over Time</h3>
            <p className="text-[12px] text-slate-500">
              Actual stored bytes vs logical size (deduplicated)
            </p>
          </div>
        </div>
        <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
          {data.length} {data.length === 1 ? 'snapshot' : 'snapshots'}
        </span>
      </div>

      <div className="h-56 w-full">
        {data.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400">
            Upload a file to begin tracking usage over time.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="usedFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="logicalFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.14} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
              <YAxis
                domain={[0, yMax]}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${v} MB`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                }}
                labelFormatter={(_, payload) => payload?.[0]?.payload?.fullTime || ''}
                formatter={(value, name) => [`${value} MB`, name === 'usedMB' ? 'Stored (quota)' : 'Logical (pre-dedup)']}
              />
              <ReferenceLine
                y={quotaMB}
                stroke="#ef4444"
                strokeDasharray="4 4"
                label={{ value: `${quotaMB} MB limit`, position: 'insideTopRight', fill: '#dc2626', fontSize: 11 }}
              />
              <Area
                type="monotone"
                dataKey="logicalMB"
                stroke="#6366f1"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                fill="url(#logicalFill)"
              />
              <Area
                type="monotone"
                dataKey="usedMB"
                stroke="#2563eb"
                strokeWidth={2.2}
                fill="url(#usedFill)"
                activeDot={{ r: 4, fill: '#2563eb' }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
