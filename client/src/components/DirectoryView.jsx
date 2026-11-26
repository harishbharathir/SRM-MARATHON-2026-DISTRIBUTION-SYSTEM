import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
  Search,
  Shirt,
  Utensils,
} from 'lucide-react';
import { useDistribution } from '../context/DistributionContext';
import { apiJson, formatDateTime } from '../lib/format';

export default function DirectoryView() {
  const { settings, stats, selectedCounterId, operatorName, pushToast } = useDistribution();

  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState(settings.activeMode);
  const [statusFilter, setStatusFilter] = useState('all');
  const [sizeFilter, setSizeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ total: 0, page: 1, totalPages: 1, items: [] });
  const [loadingList, setLoadingList] = useState(false);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const qs = new URLSearchParams({
        search,
        mode: modeFilter,
        status: statusFilter,
        size: sizeFilter,
        category: categoryFilter,
        page: String(page),
        limit: '30',
      });
      const res = await apiJson(`/api/participants?${qs.toString()}`);
      setData(res);
    } catch (err) {
      pushToast({ type: 'warning', title: 'Failed to load runners', message: err.message });
    } finally {
      setLoadingList(false);
    }
  }, [search, modeFilter, statusFilter, sizeFilter, categoryFilter, page, pushToast]);

  useEffect(() => {
    const timer = setTimeout(loadList, 180);
    return () => clearTimeout(timer);
  }, [loadList, stats.totals.jerseyClaimed, stats.totals.mealClaimed, stats.totals.totalParticipants]);

  const handleQuickRevoke = async (p, distributionType) => {
    if (!window.confirm(`Revoke ${distributionType.toUpperCase()} claim for Bib #${p.bibId} (${p.name})?`)) {
      return;
    }
    try {
      await apiJson('/api/revoke', {
        method: 'POST',
        body: JSON.stringify({
          participantId: p.id,
          distributionType,
          counterId: selectedCounterId,
          operatorName,
          reason: 'Revoked from Participants Directory',
        }),
      });
      pushToast({
        type: 'info',
        title: `Revoked ${distributionType}`,
        message: `Bib #${p.bibId} marked pending again.`,
      });
      loadList();
    } catch (err) {
      pushToast({ type: 'warning', title: 'Revoke failed', message: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-extrabold text-slate-900">
              Participant Directory
            </h1>
            <p className="text-xs text-slate-500">
              Real-time status for all {data.total.toLocaleString()} matching runners
            </p>
          </div>

          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => {
                setModeFilter('jersey');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                modeFilter === 'jersey' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              <Shirt className="w-3.5 h-3.5" />
              Filter: Jersey
            </button>
            <button
              onClick={() => {
                setModeFilter('meal');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                modeFilter === 'meal' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              <Utensils className="w-3.5 h-3.5" />
              Filter: Meal
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Bib ID, Mobile, or Name..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-medium"
          >
            <option value="all">Status: All</option>
            <option value="claimed">Status: Claimed</option>
            <option value="pending">Status: Pending</option>
          </select>

          <select
            value={sizeFilter}
            onChange={(e) => {
              setSizeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-medium"
          >
            <option value="all">Size: All</option>
            {stats.bySize.map((s) => (
              <option key={s.size} value={s.size}>
                Size: {s.size}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-medium"
          >
            <option value="all">Category: All</option>
            {stats.byCategory.map((c) => (
              <option key={c.category} value={c.category}>
                {c.category}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-slate-100 text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Bib ID</th>
                <th className="px-4 py-3">Runner</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Meal</th>
                <th className="px-4 py-3">Jersey Status</th>
                <th className="px-4 py-3">Meal Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingList && data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    Loading participants...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    No participants found matching your filters.
                  </td>
                </tr>
              ) : (
                data.items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-3 font-mono-code font-bold text-slate-900">
                      #{p.bibId}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{p.name}</p>
                      {p.email && <p className="text-xs text-slate-400">{p.email}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono-code text-slate-700">{p.mobile || '—'}</td>
                    <td className="px-4 py-3 text-slate-700 font-medium">{p.category}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 font-bold text-slate-800 text-xs">
                        {p.jerseySize}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700">{p.mealType}</td>
                    <td className="px-4 py-3">
                      {p.jerseyClaimed ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            Claimed
                          </span>
                          <span className="text-[11px] text-slate-500 hidden xl:inline" title={formatDateTime(p.jerseyClaimedAt)}>
                            {p.jerseyCounterName}
                          </span>
                          <button
                            onClick={() => handleQuickRevoke(p, 'jersey')}
                            title="Revoke Jersey Claim"
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                          <Clock className="w-3 h-3" />
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {p.mealClaimed ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            Claimed
                          </span>
                          <span className="text-[11px] text-slate-500 hidden xl:inline" title={formatDateTime(p.mealClaimedAt)}>
                            {p.mealCounterName}
                          </span>
                          <button
                            onClick={() => handleQuickRevoke(p, 'meal')}
                            title="Revoke Meal Claim"
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                          <Clock className="w-3 h-3" />
                          Pending
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong>{data.page}</strong> of <strong>{data.totalPages}</strong> ({data.total} runners)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
