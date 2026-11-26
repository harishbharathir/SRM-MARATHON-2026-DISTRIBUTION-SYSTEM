import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Globe,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Shirt,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Utensils,
  AlertTriangle,
} from 'lucide-react';
import { useDistribution } from '../context/DistributionContext';
import { apiJson } from '../lib/format';

const MAPPING_FIELDS = [
  { key: 'bibId', label: 'Bib ID *', required: true },
  { key: 'name', label: 'Full / First Name', required: false },
  { key: 'lastName', label: 'Last Name (Optional)', required: false },
  { key: 'mobile', label: 'Mobile Number', required: false },
  { key: 'jerseySize', label: 'Jersey Size', required: false },
  { key: 'category', label: 'Race Category / Distance', required: false },
  { key: 'mealType', label: 'Meal Preference', required: false },
  { key: 'email', label: 'Email', required: false },
  { key: 'gender', label: 'Gender', required: false },
];

export default function AdminView() {
  const {
    settings,
    counters,
    stats,
    presence,
    networkUrls,
    switchGlobalMode,
    updateAppSettings,
    pushToast,
  } = useDistribution();

  // Optional Admin PIN Lock
  const [unlocked, setUnlocked] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState('');

  // Excel upload state
  const [uploadingPreview, setUploadingPreview] = useState(false);
  const [committingImport, setCommittingImport] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [mapping, setMapping] = useState({});
  const [importMode, setImportMode] = useState('merge');
  const [importResult, setImportResult] = useState(null);

  // Counter form state
  const [newCounterName, setNewCounterName] = useState('');
  const [newCounterLabel, setNewCounterLabel] = useState('');
  const [newCounterMode, setNewCounterMode] = useState('global');

  // Report export state
  const [reportScope, setReportScope] = useState('all');

  // Settings form
  const [eventNameDraft, setEventNameDraft] = useState(settings.eventName || 'SRM RUN 6.0');
  const [pinDraft, setPinDraft] = useState('SRM2026');
  const [editingCounterId, setEditingCounterId] = useState(null);
  const [editCounterName, setEditCounterName] = useState('');
  const [editCounterLabel, setEditCounterLabel] = useState('');

  useEffect(() => {
    setEventNameDraft(settings.eventName || 'SRM RUN 6.0');
  }, [settings.eventName]);

  const handlePinUnlock = async (e) => {
    e.preventDefault();
    try {
      const res = await apiJson('/api/admin/verify-pin', {
        method: 'POST',
        body: JSON.stringify({ pin: pinAttempt }),
      });
      if (res.valid) {
        setUnlocked(true);
        setPinError('');
      } else {
        setPinError('Incorrect Admin PIN');
      }
    } catch (err) {
      setPinError(err.message);
    }
  };

  if (settings.pinEnabled && !unlocked) {
    return (
      <div className="max-w-md mx-auto mt-12 bg-white rounded-2xl p-6 border border-slate-200 shadow-lg">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-3 rounded-xl bg-slate-900 text-white">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-extrabold text-lg text-slate-900">Admin Access Locked</h2>
            <p className="text-xs text-slate-500">Enter Admin PIN to manage Excel data &amp; reports</p>
          </div>
        </div>
        <form onSubmit={handlePinUnlock} className="space-y-3">
          <input
            type="password"
            value={pinAttempt}
            onChange={(e) => setPinAttempt(e.target.value)}
            placeholder="Enter Admin PIN"
            className="w-full px-4 py-3 rounded-xl border border-slate-200 font-mono-code text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
            autoFocus
          />
          {pinError && <p className="text-xs font-bold text-rose-600">{pinError}</p>}
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-slate-950 text-white font-bold text-sm hover:bg-slate-800 cursor-pointer"
          >
            Unlock Admin Console
          </button>
        </form>
      </div>
    );
  }

  const handleFileSelect = async (file, sheetName) => {
    if (!file) return;
    setUploadingPreview(true);
    setImportResult(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (sheetName) formData.append('sheetName', sheetName);
      const res = await fetch('/api/upload/preview', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse spreadsheet');
      setPreviewData(data);
      setMapping(data.detectedMapping || {});
    } catch (err) {
      pushToast({ type: 'warning', title: 'Excel Read Error', message: err.message });
    } finally {
      setUploadingPreview(false);
    }
  };

  const handleSheetChange = async (sheetName) => {
    if (!previewData?.uploadToken) return;
    setUploadingPreview(true);
    try {
      const formData = new FormData();
      formData.append('uploadToken', previewData.uploadToken);
      formData.append('sheetName', sheetName);
      const res = await fetch('/api/upload/preview', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sheet switch failed');
      setPreviewData(data);
      setMapping(data.detectedMapping || {});
    } catch (err) {
      pushToast({ type: 'warning', title: 'Sheet Error', message: err.message });
    } finally {
      setUploadingPreview(false);
    }
  };

  const handleCommitImport = async () => {
    if (!previewData?.uploadToken) return;
    if (!mapping.bibId) {
      pushToast({ type: 'warning', title: 'Bib ID Required', message: 'Please map the Bib ID column.' });
      return;
    }
    if (
      importMode === 'replace' &&
      stats.totals.totalParticipants > 0 &&
      !window.confirm(
        `Replace all ${stats.totals.totalParticipants} existing participants? Choose "Merge / Upsert" instead if you want to keep current distribution progress.`
      )
    ) {
      return;
    }
    setCommittingImport(true);
    try {
      const res = await apiJson('/api/upload/commit', {
        method: 'POST',
        body: JSON.stringify({
          uploadToken: previewData.uploadToken,
          sheetName: previewData.sheetName,
          mapping,
          importMode,
        }),
      });
      setImportResult(res);
      setPreviewData(null);
      pushToast({
        type: 'success',
        title: 'Excel Imported Successfully',
        message: `${res.inserted} inserted, ${res.updated} updated.`,
      });
    } catch (err) {
      pushToast({ type: 'warning', title: 'Import Failed', message: err.message });
    } finally {
      setCommittingImport(false);
    }
  };

  const handleSeedSample = async () => {
    if (
      stats.totals.totalParticipants > 0 &&
      !window.confirm(
        `Replace all ${stats.totals.totalParticipants} current runners and claims with 60 demo runners?`
      )
    ) {
      return;
    }
    try {
      const res = await apiJson('/api/seed-sample', {
        method: 'POST',
        body: JSON.stringify({ importMode: 'replace' }),
      });
      setImportResult(res);
    } catch (err) {
      pushToast({ type: 'warning', title: 'Demo Seed Failed', message: err.message });
    }
  };

  const handleAddCounter = async (e) => {
    e.preventDefault();
    if (!newCounterName.trim()) return;
    try {
      await apiJson('/api/counters', {
        method: 'POST',
        body: JSON.stringify({
          name: newCounterName,
          label: newCounterLabel,
          modeOverride: newCounterMode,
        }),
      });
      setNewCounterName('');
      setNewCounterLabel('');
      setNewCounterMode('global');
      pushToast({ type: 'success', title: 'Counter Added', message: `${newCounterName} is now live.` });
    } catch (err) {
      pushToast({ type: 'warning', title: 'Error', message: err.message });
    }
  };

  const handleCounterPatch = async (id, patch) => {
    try {
      await apiJson(`/api/counters/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    } catch (err) {
      pushToast({ type: 'warning', title: 'Counter Update Failed', message: err.message });
    }
  };

  const handleCounterDelete = async (counter) => {
    if (!window.confirm(`Delete "${counter.name}"? Past claim history will still retain the counter name.`)) {
      return;
    }
    try {
      await apiJson(`/api/counters/${counter.id}`, { method: 'DELETE' });
      pushToast({ type: 'info', title: 'Counter Deleted', message: counter.name });
    } catch (err) {
      pushToast({ type: 'warning', title: 'Cannot Delete', message: err.message });
    }
  };

  const handleReset = async (scope, label) => {
    if (
      !window.confirm(
        `CONFIRM RESET: Are you sure you want to ${label}? This action cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await apiJson('/api/admin/reset', {
        method: 'POST',
        body: JSON.stringify({ scope }),
      });
      setImportResult(null);
    } catch (err) {
      pushToast({ type: 'warning', title: 'Reset Failed', message: err.message });
    }
  };

  const downloadReport = (format) => {
    window.location.href = `/api/admin/report?scope=${encodeURIComponent(reportScope)}&format=${format}`;
  };

  return (
    <div className="space-y-6">
      {/* Row 1: Distribution Mode + Multi-Device Network URLs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-900">
                Global Distribution Type
              </h2>
              <p className="text-xs text-slate-500">
                Changes sync immediately via Socket.IO to every connected counter desk
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-bold text-slate-700">
              Real-Time Broadcast
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => switchGlobalMode('jersey')}
              className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                settings.activeMode === 'jersey'
                  ? 'border-orange-500 bg-orange-50 ring-4 ring-orange-500/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="p-2.5 rounded-xl bg-orange-500 text-white">
                  <Shirt className="w-5 h-5" />
                </div>
                {settings.activeMode === 'jersey' && (
                  <span className="px-2 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-extrabold">
                    ACTIVE NOW
                  </span>
                )}
              </div>
              <p className="font-display font-extrabold text-base text-slate-900 mt-3">
                Jersey Distribution
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Shows runner T-shirt sizes &amp; tracks jersey claims ({stats.totals.jerseyClaimed}/
                {stats.totals.totalParticipants})
              </p>
            </button>

            <button
              type="button"
              onClick={() => switchGlobalMode('meal')}
              className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                settings.activeMode === 'meal'
                  ? 'border-emerald-500 bg-emerald-50 ring-4 ring-emerald-500/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="p-2.5 rounded-xl bg-emerald-600 text-white">
                  <Utensils className="w-5 h-5" />
                </div>
                {settings.activeMode === 'meal' && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">
                    ACTIVE NOW
                  </span>
                )}
              </div>
              <p className="font-display font-extrabold text-base text-slate-900 mt-3">
                Meal Distribution
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Shows Veg/Non-Veg meal entitlement &amp; tracks meal claims (
                {stats.totals.mealClaimed}/{stats.totals.totalParticipants})
              </p>
            </button>
          </div>

          {/* Event Title & Optional PIN */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100">
            <div className="flex gap-2">
              <input
                type="text"
                value={eventNameDraft}
                onChange={(e) => setEventNameDraft(e.target.value)}
                placeholder="Event Title"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
              />
              <button
                type="button"
                onClick={() =>
                  updateAppSettings({ eventName: eventNameDraft }).then(() =>
                    pushToast({ type: 'success', title: 'Updated Event Title', message: eventNameDraft })
                  )
                }
                className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Save
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                {settings.pinEnabled ? (
                  <Lock className="w-4 h-4 text-rose-600" />
                ) : (
                  <Unlock className="w-4 h-4 text-slate-400" />
                )}
                <span>Admin PIN Lock</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value)}
                  className="w-20 px-2 py-1 rounded border border-slate-200 text-xs font-mono-code bg-white"
                  title="Admin PIN"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateAppSettings({
                      pinEnabled: !settings.pinEnabled,
                      adminPin: pinDraft || 'SRM2026',
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    settings.pinEnabled
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                  }`}
                >
                  {settings.pinEnabled ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Network URLs + Download Reports Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Download Reports
                </h2>
                <p className="text-xs text-slate-500">
                  Export full distribution logs, counts &amp; duplicate warnings
                </p>
              </div>
              <Download className="w-5 h-5 text-indigo-600" />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Report Scope
              </label>
              <select
                value={reportScope}
                onChange={(e) => setReportScope(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900"
              >
                <option value="all">Master Complete Report (All Runners + Summary + Logs)</option>
                <option value="jersey_claimed">Jersey Claimed Only</option>
                <option value="jersey_pending">Jersey Pending Only</option>
                <option value="meal_claimed">Meal Claimed Only</option>
                <option value="meal_pending">Meal Pending Only</option>
                <option value="warnings">Duplicate Claim Warnings Audit Log</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => downloadReport('xlsx')}
                className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => downloadReport('csv')}
                className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>CSV (.csv)</span>
              </button>
            </div>
          </div>

          <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <Globe className="w-4 h-4" />
              <span>Multi-Counter Venue URLs</span>
            </div>
            <p className="text-xs text-slate-300">
              Open these URLs on other laptops/tablets on the same Wi-Fi to run Counter 1, 2, 3+ simultaneously:
            </p>
            <div className="space-y-1.5">
              {networkUrls.map((url) => (
                <div
                  key={url}
                  className="px-3 py-1.5 rounded-lg bg-white/10 font-mono-code text-xs text-white select-all"
                >
                  {url}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Excel Data Upload & Smart Column Mapper */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900">
              Upload Participant Excel Data
            </h2>
            <p className="text-xs text-slate-500">
              Supports .xlsx, .xls, and .csv with automatic header detection and flexible column mapping
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/api/sample-template"
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Sample Excel Template
            </a>
            <button
              type="button"
              onClick={handleSeedSample}
              className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load 60 Demo Runners
            </button>
          </div>
        </div>

        {/* File Dropzone */}
        <label className="block border-2 border-dashed border-slate-300 hover:border-orange-500 rounded-2xl p-6 text-center cursor-pointer transition bg-slate-50/60 hover:bg-orange-50/30">
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelect(f);
              e.target.value = '';
            }}
          />
          <Upload className="w-8 h-8 text-orange-500 mx-auto mb-2" />
          <p className="font-bold text-sm text-slate-900">
            {uploadingPreview
              ? 'Reading Excel file...'
              : 'Click to choose Excel (.xlsx / .xls / .csv) file'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Any extra columns in your spreadsheet are preserved automatically in reports.
          </p>
        </label>

        {importResult && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-sm text-emerald-950">
              <p className="font-bold">
                Import Complete: {importResult.inserted} inserted, {importResult.updated} updated,{' '}
                {importResult.skipped} skipped.
              </p>
              {importResult.errors?.length > 0 && (
                <ul className="mt-1 text-xs text-amber-800 list-disc pl-4">
                  {importResult.errors.slice(0, 5).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Column Mapping & Preview */}
        {previewData && (
          <div className="border border-slate-200 rounded-2xl p-5 space-y-5 bg-slate-50/50">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900">
                  Preview: {previewData.fileName} ({previewData.totalRows} rows)
                </h3>
                <p className="text-xs text-slate-500">
                  Verify auto-detected columns before importing
                </p>
              </div>
              {previewData.sheetNames?.length > 1 && (
                <select
                  value={previewData.sheetName}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                >
                  {previewData.sheetNames.map((s) => (
                    <option key={s} value={s}>
                      Sheet: {s}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {MAPPING_FIELDS.map((field) => (
                <div key={field.key} className="bg-white p-3 rounded-xl border border-slate-200">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {field.label}
                  </label>
                  <select
                    value={mapping[field.key] || ''}
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold bg-slate-50"
                  >
                    <option value="">-- Not Mapped --</option>
                    {previewData.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {/* Sample 5 Rows */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    {previewData.headers.map((h) => (
                      <th key={h} className="px-3 py-2 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewData.sampleRows.slice(0, 5).map((row, idx) => (
                    <tr key={idx}>
                      {previewData.headers.map((h) => (
                        <td key={h} className="px-3 py-2 whitespace-nowrap text-slate-600">
                          {row[h] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  <span>Replace All Runners &amp; Reset Claims</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                  />
                  <span>Merge / Upsert (Keep Existing Claims)</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewData(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={committingImport}
                  onClick={handleCommitImport}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
                >
                  {committingImport
                    ? 'Importing...'
                    : `Import ${previewData.totalRows} Participants`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Row 3: Multi-Counter Configuration */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
        <div>
          <h2 className="font-display text-lg font-extrabold text-slate-900">
            Distribution Counters Management
          </h2>
          <p className="text-xs text-slate-500">
            Add or customize counters. Each counter can follow the Global Mode or stay pinned to Jersey or Meal.
          </p>
        </div>

        {/* Add Counter Form */}
        <form onSubmit={handleAddCounter} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="text"
            value={newCounterName}
            onChange={(e) => setNewCounterName(e.target.value)}
            placeholder="Counter Name (e.g. Counter 4)"
            className="sm:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
            required
          />
          <input
            type="text"
            value={newCounterLabel}
            onChange={(e) => setNewCounterLabel(e.target.value)}
            placeholder="Location / Note (e.g. VIP Gate)"
            className="sm:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
          />
          <select
            value={newCounterMode}
            onChange={(e) => setNewCounterMode(e.target.value)}
            className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
          >
            <option value="global">Follow Global</option>
            <option value="jersey">Always Jersey</option>
            <option value="meal">Always Meal</option>
          </select>
          <button
            type="submit"
            className="sm:col-span-2 py-2.5 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Counter</span>
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {counters.map((counter) => {
            const cStats = stats.byCounter.find((s) => s.id === counter.id);
            const online = (presence.byCounter?.[String(counter.id)] || []).length;
            return (
              <div
                key={counter.id}
                className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  {editingCounterId === counter.id ? (
                    <div className="flex-1 space-y-1.5 mr-2">
                      <input
                        type="text"
                        value={editCounterName}
                        onChange={(e) => setEditCounterName(e.target.value)}
                        className="w-full px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                        placeholder="Counter Name"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={editCounterLabel}
                          onChange={(e) => setEditCounterLabel(e.target.value)}
                          className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs"
                          placeholder="Location"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await handleCounterPatch(counter.id, {
                              name: editCounterName,
                              label: editCounterLabel,
                            });
                            setEditingCounterId(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            online > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        />
                        <h3 className="font-display font-bold text-base text-slate-900">
                          {counter.name}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {counter.label || 'No location tag'} • {online} connected
                      </p>
                    </div>
                  )}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (editingCounterId === counter.id) {
                          setEditingCounterId(null);
                        } else {
                          setEditingCounterId(counter.id);
                          setEditCounterName(counter.name);
                          setEditCounterLabel(counter.label || '');
                        }
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                      title="Rename Counter"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCounterDelete(counter)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete Counter"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={counter.mode_override}
                    onChange={(e) =>
                      handleCounterPatch(counter.id, { modeOverride: e.target.value })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                  >
                    <option value="global">Mode: Follow Global</option>
                    <option value="jersey">Mode: Jersey Only</option>
                    <option value="meal">Mode: Meal Only</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      handleCounterPatch(counter.id, { isActive: !counter.is_active })
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      counter.is_active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {counter.is_active ? 'Status: Active' : 'Status: Paused'}
                  </button>
                </div>

                {cStats && (
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pt-2 border-t border-slate-200/70">
                    <span>Jersey: {cStats.jerseyCount}</span>
                    <span>Meal: {cStats.mealCount}</span>
                    <span className="text-rose-600">Blocked: {cStats.warningsCount}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Row 4: Danger Zone */}
      <div className="bg-rose-50/70 rounded-2xl p-6 border border-rose-200 space-y-4">
        <div className="flex items-center gap-2.5 text-rose-900">
          <AlertTriangle className="w-5 h-5 text-rose-600" />
          <h2 className="font-display font-extrabold text-base">Reset &amp; Cleanup Controls</h2>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => handleReset('jersey', 'reset ALL Jersey claims to Pending')}
            className="px-4 py-2 rounded-xl bg-white border border-rose-300 hover:bg-rose-100 text-rose-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reset Jersey Claims
          </button>
          <button
            type="button"
            onClick={() => handleReset('meal', 'reset ALL Meal claims to Pending')}
            className="px-4 py-2 rounded-xl bg-white border border-rose-300 hover:bg-rose-100 text-rose-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reset Meal Claims
          </button>
          <button
            type="button"
            onClick={() => handleReset('both', 'reset ALL Jersey & Meal claims')}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
          >
            Reset All Claims (Keep Runners)
          </button>
          <button
            type="button"
            onClick={() =>
              handleReset('all_data', 'DELETE all uploaded participants and distribution logs')
            }
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
          >
            Clear All Participants &amp; Logs
          </button>
        </div>
      </div>
    </div>
  );
}
