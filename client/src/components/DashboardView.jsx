import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  MonitorCheck,
  ScanBarcode,
  ShieldAlert,
  Shirt,
  TrendingUp,
  Users,
  Utensils,
} from 'lucide-react';
import { useDistribution } from '../context/DistributionContext';
import { formatRelativeTime } from '../lib/format';

export default function DashboardView() {
  const { stats, logs, presence, settings, setActiveView, switchGlobalMode } = useDistribution();
  const t = stats.totals;
  const isMeal = settings.activeMode === 'meal';

  const maxTimeline = Math.max(
    1,
    ...(stats.timeline || []).map((b) => (b.jersey || 0) + (b.meal || 0))
  );

  return (
    <div className="space-y-6">
      {/* Hero Active Mode & Command Banner */}
      <div
        className={`rounded-2xl p-6 text-white shadow-lg relative overflow-hidden ${
          isMeal
            ? 'bg-gradient-to-r from-emerald-900 via-teal-800 to-emerald-700'
            : 'bg-gradient-to-r from-slate-900 via-indigo-950 to-orange-700'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative z-10">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-bold tracking-wider uppercase mb-3">
              {isMeal ? <Utensils className="w-3.5 h-3.5" /> : <Shirt className="w-3.5 h-3.5" />}
              <span>Active Global Mode: {isMeal ? 'Meal Distribution' : 'Jersey Distribution'}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              {settings.eventName} Live Command Center
            </h1>
            <p className="text-sm sm:text-base text-white/80 mt-1 max-w-2xl">
              Real-time multi-counter tracking via WebSocket. Switching mode instantly updates every synced distribution desk.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => switchGlobalMode(isMeal ? 'jersey' : 'meal')}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-sm font-bold flex items-center gap-2 transition cursor-pointer backdrop-blur-sm"
            >
              {isMeal ? <Shirt className="w-4 h-4" /> : <Utensils className="w-4 h-4" />}
              <span>Switch to {isMeal ? 'Jersey' : 'Meal'} Mode</span>
            </button>
            <button
              onClick={() => setActiveView('counter')}
              className="px-5 py-2.5 rounded-xl bg-white text-slate-950 hover:bg-slate-100 text-sm font-extrabold flex items-center gap-2 shadow-md transition cursor-pointer"
            >
              <ScanBarcode className="w-4 h-4" />
              <span>Open Counter Desk</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State CTA if no Excel data uploaded yet */}
      {t.totalParticipants === 0 && (
        <div className="bg-amber-50 border-2 border-dashed border-amber-300 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-amber-100 text-amber-700 shrink-0">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-bold text-lg text-amber-950">
                No Participant Excel Data Loaded Yet
              </h3>
              <p className="text-sm text-amber-800 mt-0.5">
                Upload your SRM RUN 6.0 Excel (.xlsx / .csv) sheet in Admin, or load the 60-runner demo dataset to test live counters.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveView('admin')}
            className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold shrink-0 shadow-sm transition cursor-pointer"
          >
            Go to Upload &amp; Admin
          </button>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Total Participants */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Registered Runners
            </span>
            <div className="p-2 rounded-xl bg-slate-100 text-slate-700">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold text-slate-900">
              {t.totalParticipants.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-slate-500">total in Excel</span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-1.5">
            <MonitorCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>{stats.byCounter.filter((c) => c.isActive).length} active counters configured</span>
          </div>
        </div>

        {/* Jersey KPI */}
        <div
          className={`bg-white rounded-2xl p-5 border shadow-sm transition ${
            !isMeal ? 'border-orange-300 ring-2 ring-orange-500/15' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
              Jerseys Distributed
              {!isMeal && (
                <span className="px-1.5 py-0.5 text-[10px] rounded bg-orange-100 text-orange-700">ACTIVE</span>
              )}
            </span>
            <div className="p-2 rounded-xl bg-orange-50 text-orange-600">
              <Shirt className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-3xl font-extrabold text-slate-900">
                {t.jerseyClaimed.toLocaleString()}
              </span>
              <span className="text-sm font-semibold text-slate-400">
                / {t.totalParticipants.toLocaleString()}
              </span>
            </div>
            <span className="text-sm font-extrabold text-orange-600">{t.jerseyRate}%</span>
          </div>
          <div className="mt-3 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-orange-500 to-amber-500 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, t.jerseyRate)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 font-medium">
            {t.jerseyPending.toLocaleString()} remaining pending
          </p>
        </div>

        {/* Meal KPI */}
        <div
          className={`bg-white rounded-2xl p-5 border shadow-sm transition ${
            isMeal ? 'border-emerald-300 ring-2 ring-emerald-500/15' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
              Meals Distributed
              {isMeal && (
                <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-100 text-emerald-700">ACTIVE</span>
              )}
            </span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <Utensils className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-3xl font-extrabold text-slate-900">
                {t.mealClaimed.toLocaleString()}
              </span>
              <span className="text-sm font-semibold text-slate-400">
                / {t.totalParticipants.toLocaleString()}
              </span>
            </div>
            <span className="text-sm font-extrabold text-emerald-600">{t.mealRate}%</span>
          </div>
          <div className="mt-3 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, t.mealRate)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 font-medium">
            {t.mealPending.toLocaleString()} remaining pending
          </p>
        </div>

        {/* Duplicate Warnings Blocked */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-rose-600">
              Duplicate Warnings
            </span>
            <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
              <ShieldAlert className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold text-slate-900">
              {t.duplicateWarnings.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-slate-500">blocked attempts</span>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Double-claims automatically prevented &amp; logged across all counters.
          </p>
        </div>
      </div>

      {/* Main Analytics Row: Size Breakdown + Category Breakdown + Meal Preference */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Jersey Size Inventory */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Jersey Size Inventory
              </h2>
              <p className="text-xs text-slate-500">Claimed vs remaining stock per size</p>
            </div>
            <Shirt className="w-5 h-5 text-orange-500" />
          </div>

          {stats.bySize.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No size data available yet</p>
          ) : (
            <div className="space-y-3">
              {stats.bySize.map((row) => {
                const pct = row.total > 0 ? Math.round((row.claimed / row.total) * 100) : 0;
                return (
                  <div key={row.size} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center justify-center min-w-[36px] px-2 py-0.5 rounded-md font-bold bg-slate-900 text-white">
                          {row.size}
                        </span>
                        <span className="font-semibold text-slate-700">
                          {row.claimed} / {row.total} claimed
                        </span>
                      </div>
                      <span className="font-bold text-orange-600">{row.pending} left</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-orange-500 to-amber-400 rounded-full transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Category Breakdown */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Race Category Progress
              </h2>
              <p className="text-xs text-slate-500">
                Showing {isMeal ? 'Meal' : 'Jersey'} distribution by distance
              </p>
            </div>
            <TrendingUp className="w-5 h-5 text-indigo-500" />
          </div>

          {stats.byCategory.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No category data available yet</p>
          ) : (
            <div className="space-y-3.5">
              {stats.byCategory.map((cat) => {
                const claimed = isMeal ? cat.mealClaimed : cat.jerseyClaimed;
                const pending = isMeal ? cat.mealPending : cat.jerseyPending;
                const pct = cat.total > 0 ? Math.round((claimed / cat.total) * 100) : 0;
                return (
                  <div key={cat.category} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800 mb-1.5">
                      <span>{cat.category}</span>
                      <span>
                        {claimed}/{cat.total} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isMeal ? 'bg-emerald-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span>Jersey: {cat.jerseyClaimed}/{cat.total}</span>
                      <span>Meal: {cat.mealClaimed}/{cat.total}</span>
                      <span className="font-semibold text-slate-700">{pending} pending</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Meal Preference & Throughput */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Meal Preference Breakdown
                </h2>
                <p className="text-xs text-slate-500">Claimed vs remaining per meal type</p>
              </div>
              <Utensils className="w-5 h-5 text-emerald-500" />
            </div>

            {stats.byMealType.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">No meal data yet</p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {stats.byMealType.map((m) => (
                  <div key={m.mealType} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                    <p className="text-xs font-bold text-slate-600 truncate">{m.mealType}</p>
                    <p className="font-display text-xl font-extrabold text-slate-900 mt-1">
                      {m.claimed}
                      <span className="text-xs font-semibold text-slate-400"> / {m.total}</span>
                    </p>
                    <p className="text-[11px] font-semibold text-emerald-600 mt-0.5">
                      {m.pending} left
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 15-min Throughput Bar Strip */}
          <div className="pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-700">Recent Throughput (15m buckets)</span>
              <span className="text-[11px] text-slate-400">Live updates</span>
            </div>
            {stats.timeline.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">
                Distribution trend bars appear as claims arrive
              </p>
            ) : (
              <div className="flex items-end gap-1.5 h-20 pt-2">
                {stats.timeline.map((b) => {
                  const totalB = (b.jersey || 0) + (b.meal || 0);
                  const hPct = Math.max(12, Math.round((totalB / maxTimeline) * 100));
                  return (
                    <div key={b.time} className="flex-1 flex flex-col items-center gap-1 group">
                      <div
                        className="w-full rounded-t-md bg-gradient-to-t from-orange-500 to-amber-400 transition-all"
                        style={{ height: `${hPct}%` }}
                        title={`${b.time}: ${b.jersey} Jersey, ${b.meal} Meal`}
                      />
                      <span className="text-[9px] font-mono-code text-slate-400 truncate">
                        {b.time}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Live Multi-Counter Status + Live Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Counters */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Multi-Counter Live Board
              </h2>
              <p className="text-xs text-slate-500">Real-time socket presence &amp; volume</p>
            </div>
            <button
              onClick={() => setActiveView('admin')}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Manage Counters →
            </button>
          </div>

          <div className="space-y-3">
            {stats.byCounter.map((counter) => {
              const onlineSessions = presence.byCounter?.[String(counter.id)] || [];
              const isOnline = onlineSessions.length > 0;
              const effectiveMode =
                counter.modeOverride !== 'global' ? counter.modeOverride : settings.activeMode;
              return (
                <div
                  key={counter.id}
                  className={`p-3.5 rounded-xl border transition ${
                    counter.isActive
                      ? 'border-slate-200 bg-slate-50/60'
                      : 'border-slate-200 bg-slate-100/70 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                          isOnline ? 'bg-emerald-500 shadow-sm shadow-emerald-500/60' : 'bg-slate-300'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{counter.name}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {counter.label || 'General Desk'}
                          {isOnline &&
                            ` • ${onlineSessions.length} active (${onlineSessions
                              .map((s) => s.operatorName || 'Staff')
                              .join(', ')})`}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase shrink-0 ${
                        effectiveMode === 'meal'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {effectiveMode}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                    <div className="bg-white rounded-lg p-1.5 border border-slate-100">
                      <p className="text-[10px] font-semibold text-slate-400">JERSEY</p>
                      <p className="text-sm font-extrabold text-orange-600">{counter.jerseyCount}</p>
                    </div>
                    <div className="bg-white rounded-lg p-1.5 border border-slate-100">
                      <p className="text-[10px] font-semibold text-slate-400">MEAL</p>
                      <p className="text-sm font-extrabold text-emerald-600">{counter.mealCount}</p>
                    </div>
                    <div className="bg-white rounded-lg p-1.5 border border-slate-100">
                      <p className="text-[10px] font-semibold text-slate-400">WARN</p>
                      <p className="text-sm font-extrabold text-rose-600">{counter.warningsCount}</p>
                    </div>
                    <div className="bg-white rounded-lg p-1.5 border border-slate-100">
                      <p className="text-[10px] font-semibold text-slate-400">LAST</p>
                      <p className="text-[11px] font-bold text-slate-700 truncate">
                        {counter.lastActivity ? formatRelativeTime(counter.lastActivity) : '—'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Real-time Activity & Warnings Feed */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Real-Time Distribution Feed
              </h2>
              <p className="text-xs text-slate-500">
                Instant stream of claims &amp; already-claimed alerts across all counters
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
              <Clock className="w-3.5 h-3.5" />
              Last {logs.length} events
            </span>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {logs.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                No distribution events yet. Claims made at any counter will appear here instantaneously.
              </div>
            ) : (
              logs.map((log) => {
                const isWarn = log.action === 'duplicate_warning';
                const isRevoke = log.action === 'revoked';
                return (
                  <div
                    key={log.id}
                    className={`p-3 rounded-xl border flex items-start justify-between gap-3 text-sm ${
                      isWarn
                        ? 'bg-rose-50 border-rose-200 text-rose-950'
                        : isRevoke
                          ? 'bg-amber-50 border-amber-200 text-amber-950'
                          : 'bg-slate-50 border-slate-200/80 text-slate-800'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isWarn ? (
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            isRevoke
                              ? 'text-amber-600'
                              : log.distribution_type === 'meal'
                                ? 'text-emerald-600'
                                : 'text-orange-600'
                          }`}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold leading-snug">
                          <span className="font-mono-code font-bold">#{log.bib_id}</span>{' '}
                          <span>{log.participant_name}</span>{' '}
                          <span
                            className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-bold uppercase ml-1 ${
                              isWarn
                                ? 'bg-rose-200 text-rose-800'
                                : isRevoke
                                  ? 'bg-amber-200 text-amber-800'
                                  : log.distribution_type === 'meal'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-orange-100 text-orange-700'
                            }`}
                          >
                            {isWarn
                              ? `ALREADY CLAIMED (${log.distribution_type})`
                              : isRevoke
                                ? `REVOKED (${log.distribution_type})`
                                : `${log.distribution_type} ISSUED`}
                          </span>
                        </p>
                        <p className="text-xs opacity-75 mt-0.5 truncate">
                          {log.counter_name}
                          {log.operator_name ? ` • ${log.operator_name}` : ''}
                          {log.details ? ` • ${log.details}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium opacity-70 whitespace-nowrap shrink-0">
                      {formatRelativeTime(log.created_at)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
