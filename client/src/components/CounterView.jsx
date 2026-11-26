import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Hash,
  MapPin,
  Phone,
  RotateCcw,
  ScanBarcode,
  Search,
  Shirt,
  Sparkles,
  UserCheck,
  Utensils,
  Zap,
} from 'lucide-react';
import { useDistribution } from '../context/DistributionContext';
import { apiJson, formatDateTime, formatRelativeTime } from '../lib/format';
import { playSuccessChime, playWarningAlert } from '../lib/audio';

export default function CounterView() {
  const {
    counters,
    selectedCounter,
    selectedCounterId,
    setSelectedCounterId,
    operatorName,
    setOperatorName,
    stationModeOverride,
    setStationModeOverride,
    effectiveCounterMode,
    settings,
    stats,
    logs,
    socket,
    pushToast,
    setActiveView,
  } = useDistribution();

  const [query, setQuery] = useState('');
  const [quickScanClaim, setQuickScanClaim] = useState(false);
  const [searching, setSearching] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [selectedRunner, setSelectedRunner] = useState(null);
  const [claimBanner, setClaimBanner] = useState(null); // { type: 'claimed' | 'already_claimed' | 'revoked', message, details }
  const [notFoundQuery, setNotFoundQuery] = useState('');

  const inputRef = useRef(null);
  const selectedRunnerRef = useRef(null);
  selectedRunnerRef.current = selectedRunner;
  const autoLookupTimerRef = useRef(null);
  const lookupAbortRef = useRef(null);
  const lookupSeqRef = useRef(0);
  const skipClearOnEmptyRef = useRef(false);
  const quickScanClaimRef = useRef(quickScanClaim);
  quickScanClaimRef.current = quickScanClaim;
  const performLookupRef = useRef(null);

  const isMeal = effectiveCounterMode === 'meal';

  // Auto-focus search input when entering Counter Desk
  useEffect(() => {
    inputRef.current?.focus();
  }, [effectiveCounterMode]);

  // Real-time update of currently displayed runner if claimed/revoked from ANOTHER counter!
  useEffect(() => {
    if (!socket) return;

    const onProcessed = ({ participant }) => {
      if (!participant) return;
      if (selectedRunnerRef.current && selectedRunnerRef.current.id === participant.id) {
        setSelectedRunner(participant);
      }
      setLookupResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          exactMatches: prev.exactMatches.map((p) => (p.id === participant.id ? participant : p)),
          suggestions: prev.suggestions.map((p) => (p.id === participant.id ? participant : p)),
        };
      });
    };

    const onRevoked = ({ participant, distributionType }) => {
      if (!participant) return;
      if (selectedRunnerRef.current && selectedRunnerRef.current.id === participant.id) {
        setSelectedRunner(participant);
        setClaimBanner((prev) =>
          prev && prev.distributionType === distributionType ? null : prev
        );
      }
      setLookupResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          exactMatches: prev.exactMatches.map((p) => (p.id === participant.id ? participant : p)),
          suggestions: prev.suggestions.map((p) => (p.id === participant.id ? participant : p)),
        };
      });
    };

    socket.on('claim:processed', onProcessed);
    socket.on('claim:revoked', onRevoked);
    return () => {
      socket.off('claim:processed', onProcessed);
      socket.off('claim:revoked', onRevoked);
    };
  }, [socket]);

  const selectRunnerAndCheck = useCallback(
    (runner, modeToCheck = effectiveCounterMode) => {
      setSelectedRunner(runner);
      setNotFoundQuery('');
      const already = modeToCheck === 'meal' ? runner.mealClaimed : runner.jerseyClaimed;
      if (already) {
        if (settings.soundEnabled) playWarningAlert();
        setClaimBanner({
          type: 'already_claimed',
          distributionType: modeToCheck,
          claimedAt: modeToCheck === 'meal' ? runner.mealClaimedAt : runner.jerseyClaimedAt,
          counterName: modeToCheck === 'meal' ? runner.mealCounterName : runner.jerseyCounterName,
          operator: modeToCheck === 'meal' ? runner.mealOperator : runner.jerseyOperator,
        });
      } else {
        setClaimBanner(null);
      }
    },
    [effectiveCounterMode, settings.soundEnabled]
  );

  // Re-evaluate banner if mode switches live while a runner is open
  useEffect(() => {
    if (selectedRunner) {
      const already = isMeal ? selectedRunner.mealClaimed : selectedRunner.jerseyClaimed;
      if (already) {
        if (claimBanner?.type === 'claimed' && claimBanner?.distributionType === effectiveCounterMode) {
          return;
        }
        setClaimBanner({
          type: 'already_claimed',
          distributionType: effectiveCounterMode,
          claimedAt: isMeal ? selectedRunner.mealClaimedAt : selectedRunner.jerseyClaimedAt,
          counterName: isMeal ? selectedRunner.mealCounterName : selectedRunner.jerseyCounterName,
          operator: isMeal ? selectedRunner.mealOperator : selectedRunner.jerseyOperator,
        });
      } else {
        setClaimBanner(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveCounterMode]);

  const handleClaim = async (runnerToClaim) => {
    const target = runnerToClaim || selectedRunner;
    if (!target || claiming) return;
    setClaiming(true);
    try {
      const res = await apiJson('/api/claim', {
        method: 'POST',
        body: JSON.stringify({
          participantId: target.id,
          distributionType: effectiveCounterMode,
          counterId: selectedCounterId,
          operatorName,
        }),
      });

      setSelectedRunner(res.participant);
      setLookupResult((prev) =>
        prev
          ? {
              ...prev,
              exactMatches: prev.exactMatches.map((p) =>
                p.id === res.participant.id ? res.participant : p
              ),
            }
          : prev
      );
      if (settings.soundEnabled) playSuccessChime();
      setClaimBanner({
        type: 'claimed',
        distributionType: effectiveCounterMode,
        claimedAt:
          effectiveCounterMode === 'meal'
            ? res.participant.mealClaimedAt
            : res.participant.jerseyClaimedAt,
        counterName: selectedCounter?.name || 'Counter',
      });
      skipClearOnEmptyRef.current = true;
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 60);
    } catch (err) {
      if (err.status === 409 && err.data?.alreadyClaimed) {
        if (settings.soundEnabled) playWarningAlert();
        const p = err.data.participant;
        const prevClaim = err.data.previousClaim || {};
        if (p) setSelectedRunner(p);
        setClaimBanner({
          type: 'already_claimed',
          distributionType: err.data.distributionType || effectiveCounterMode,
          claimedAt: prevClaim.claimedAt,
          counterName: prevClaim.counterName,
          operator: prevClaim.operatorName,
          loggedWarning: true,
        });
      } else {
        pushToast({ type: 'warning', title: 'Claim Error', message: err.message });
      }
    } finally {
      setClaiming(false);
    }
  };

  const performLookup = useCallback(
    async (rawInput, { source = 'auto' } = {}) => {
      const raw = String(rawInput || '').trim();
      if (!raw) return;

      if (lookupAbortRef.current) {
        lookupAbortRef.current.abort();
      }
      const controller = new AbortController();
      lookupAbortRef.current = controller;
      const reqSeq = ++lookupSeqRef.current;

      setSearching(true);
      setNotFoundQuery('');
      setClaimBanner(null);

      try {
        const data = await apiJson(`/api/lookup?q=${encodeURIComponent(raw)}`, {
          signal: controller.signal,
        });
        if (reqSeq !== lookupSeqRef.current) return;

        setLookupResult(data);

        if (data.exactMatches.length === 1) {
          const match = data.exactMatches[0];
          if (quickScanClaim) {
            setSelectedRunner(match);
            await handleClaim(match);
          } else {
            selectRunnerAndCheck(match);
          }
        } else if (data.exactMatches.length > 1) {
          // Multiple participants share this mobile number
          setSelectedRunner(null);
        } else if (data.suggestions.length === 1 && (source === 'submit' || raw.length >= 4)) {
          selectRunnerAndCheck(data.suggestions[0]);
        } else if (data.suggestions.length === 0) {
          setSelectedRunner(null);
          setNotFoundQuery(raw);
          if (source === 'submit' && settings.soundEnabled) {
            playWarningAlert();
          }
        } else {
          setSelectedRunner(null);
        }
      } catch (err) {
        if (err.name === 'AbortError' || reqSeq !== lookupSeqRef.current) return;
        pushToast({ type: 'warning', title: 'Lookup Failed', message: err.message });
      } finally {
        if (reqSeq === lookupSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [quickScanClaim, selectRunnerAndCheck, handleClaim, settings.soundEnabled, pushToast]
  );

  performLookupRef.current = performLookup;

  const handleSearch = async (e, overrideQuery) => {
    if (e) e.preventDefault();
    const raw = (overrideQuery !== undefined ? overrideQuery : query).trim();
    if (!raw) return;
    if (autoLookupTimerRef.current) {
      clearTimeout(autoLookupTimerRef.current);
      autoLookupTimerRef.current = null;
    }
    await performLookup(raw, { source: 'submit' });
  };

  // Automatically capture and look up Bib ID / Mobile / Name as the operator types or scans
  useEffect(() => {
    if (autoLookupTimerRef.current) {
      clearTimeout(autoLookupTimerRef.current);
      autoLookupTimerRef.current = null;
    }

    const trimmed = query.trim();
    if (!trimmed) {
      if (lookupAbortRef.current) {
        lookupAbortRef.current.abort();
        lookupAbortRef.current = null;
      }
      lookupSeqRef.current += 1;
      setSearching(false);
      if (skipClearOnEmptyRef.current) {
        skipClearOnEmptyRef.current = false;
        return;
      }
      setLookupResult(null);
      setSelectedRunner(null);
      setClaimBanner(null);
      setNotFoundQuery('');
      return;
    }

    if (trimmed.length < 2) {
      setNotFoundQuery('');
      return;
    }

    const delayMs = quickScanClaimRef.current ? 220 : 160;
    autoLookupTimerRef.current = setTimeout(() => {
      autoLookupTimerRef.current = null;
      performLookupRef.current?.(trimmed, { source: 'auto' });
    }, delayMs);

    return () => {
      if (autoLookupTimerRef.current) {
        clearTimeout(autoLookupTimerRef.current);
        autoLookupTimerRef.current = null;
      }
    };
  }, [query]);

  // Global keyboard / barcode scanner capture when Counter Desk is active
  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const active = document.activeElement;
      const tag = active?.tagName;
      const inField =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable;
      if (inField) return;

      if (e.key.length === 1 && /^[a-zA-Z0-9+\-]$/.test(e.key)) {
        e.preventDefault();
        inputRef.current?.focus();
        const hadResolvedCard = Boolean(selectedRunnerRef.current);
        if (hadResolvedCard) {
          setSelectedRunner(null);
          setClaimBanner(null);
          setNotFoundQuery('');
        }
        setQuery((prev) => (hadResolvedCard ? e.key : prev + e.key));
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown);
      if (lookupAbortRef.current) {
        lookupAbortRef.current.abort();
      }
    };
  }, []);

  const handleRevoke = async () => {
    if (!selectedRunner) return;
    const itemLabel = isMeal ? 'Meal' : 'Jersey';
    if (
      !window.confirm(
        `Are you sure you want to REVOKE the ${itemLabel} claim for #${selectedRunner.bibId} (${selectedRunner.name})?`
      )
    ) {
      return;
    }
    try {
      const res = await apiJson('/api/revoke', {
        method: 'POST',
        body: JSON.stringify({
          participantId: selectedRunner.id,
          distributionType: effectiveCounterMode,
          counterId: selectedCounterId,
          operatorName,
          reason: `Revoked at ${selectedCounter?.name || 'Counter'}`,
        }),
      });
      setSelectedRunner(res.participant);
      setClaimBanner({
        type: 'revoked',
        distributionType: effectiveCounterMode,
      });
    } catch (err) {
      pushToast({ type: 'warning', title: 'Revoke Failed', message: err.message });
    }
  };

  const clearLookup = () => {
    if (autoLookupTimerRef.current) {
      clearTimeout(autoLookupTimerRef.current);
      autoLookupTimerRef.current = null;
    }
    if (lookupAbortRef.current) {
      lookupAbortRef.current.abort();
      lookupAbortRef.current = null;
    }
    skipClearOnEmptyRef.current = false;
    setQuery('');
    setLookupResult(null);
    setSelectedRunner(null);
    setClaimBanner(null);
    setNotFoundQuery('');
    setSearching(false);
    inputRef.current?.focus();
  };

  const activeCounterStats = stats.byCounter.find((c) => c.id === selectedCounter?.id);
  const counterRecentLogs = logs.filter((l) => l.counter_id === selectedCounter?.id).slice(0, 8);

  const isAlreadyClaimed = selectedRunner
    ? isMeal
      ? selectedRunner.mealClaimed
      : selectedRunner.jerseyClaimed
    : false;

  const isJustClaimedHere =
    claimBanner?.type === 'claimed' && claimBanner?.distributionType === effectiveCounterMode;

  const showAlreadyClaimedWarning = isAlreadyClaimed && !isJustClaimedHere && !claiming;

  return (
    <div className="space-y-6">
      {/* Counter Station Config Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Active Counter Station
            </label>
            <select
              value={selectedCounterId || ''}
              onChange={(e) => setSelectedCounterId(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30"
            >
              {counters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.label ? `— ${c.label}` : ''} {!c.is_active ? '(Paused)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Volunteer / Operator Name
            </label>
            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="Your name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Station Mode
            </label>
            <select
              value={stationModeOverride}
              onChange={(e) => setStationModeOverride(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30"
            >
              <option value="follow">
                Follow Global ({settings.activeMode === 'meal' ? 'Meal' : 'Jersey'})
              </option>
              <option value="jersey">Lock This Counter: Jersey</option>
              <option value="meal">Lock This Counter: Meal</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setQuickScanClaim((v) => !v)}
              className={`w-full px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                quickScanClaim
                  ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
              title="Auto-claim immediately when exact Bib ID is submitted"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>1-Scan Claim: {quickScanClaim ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </div>

      {stats.totals.totalParticipants === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-4">
          <p className="text-sm font-medium text-amber-900">
            No participant Excel data loaded yet. Upload your spreadsheet or load sample runners first.
          </p>
          <button
            onClick={() => setActiveView('admin')}
            className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Upload Excel
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Main Counter Station */}
        <div className="lg:col-span-8 space-y-5">
          {/* Active Mode Indicator Strip */}
          <div
            className={`rounded-2xl p-4 sm:p-5 text-white shadow-md flex flex-wrap items-center justify-between gap-4 ${
              isMeal
                ? 'bg-gradient-to-r from-emerald-700 to-teal-600'
                : 'bg-gradient-to-r from-orange-600 to-rose-600'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="p-3 rounded-xl bg-white/20 backdrop-blur-sm">
                {isMeal ? <Utensils className="w-6 h-6" /> : <Shirt className="w-6 h-6" />}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-white/80">
                  {selectedCounter?.name || 'Counter'} {selectedCounter?.label ? `• ${selectedCounter.label}` : ''}
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
                  {isMeal ? 'MEAL DISTRIBUTION ACTIVE' : 'JERSEY DISTRIBUTION ACTIVE'}
                </h2>
              </div>
            </div>

            {activeCounterStats && (
              <div className="flex items-center gap-4 bg-black/15 px-4 py-2 rounded-xl">
                <div className="text-center">
                  <p className="text-[10px] uppercase font-bold text-white/75">Issued Here</p>
                  <p className="font-display text-xl font-extrabold">
                    {isMeal ? activeCounterStats.mealCount : activeCounterStats.jerseyCount}
                  </p>
                </div>
                <div className="h-7 w-px bg-white/25" />
                <div className="text-center">
                  <p className="text-[10px] uppercase font-bold text-white/75">Blocked</p>
                  <p className="font-display text-xl font-extrabold">
                    {activeCounterStats.warningsCount}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Search Input Box */}
          <form
            onSubmit={handleSearch}
            className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-bold text-slate-800">
                Enter or Scan Bib ID / Mobile Number
              </label>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Auto-Capture ON
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <ScanBarcode className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    skipClearOnEmptyRef.current = false;
                    setQuery(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') clearLookup();
                  }}
                  placeholder="e.g. SF101, SM101, TSRMR-SF001, or 8015754867 (auto-captures)"
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl border-2 border-slate-200 font-mono-code text-lg font-bold text-slate-900 focus:outline-none focus:border-slate-900 transition"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="px-6 py-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" />
                <span>{searching ? 'Checking...' : 'Lookup Runner'}</span>
              </button>
              {(query || selectedRunner || lookupResult || notFoundQuery) && (
                <button
                  type="button"
                  onClick={clearLookup}
                  className="px-4 py-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-sm cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Automatically captures Bib IDs, TSRMR-* aliases, mobile numbers, or runner names as you type or scan — no Enter key needed.
            </p>
          </form>

          {/* Not Found Alert */}
          {notFoundQuery && (
            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-5 flex items-center gap-4 animate-shake-alert">
              <div className="p-3 rounded-xl bg-rose-100 text-rose-600 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display font-extrabold text-rose-950 text-base">
                  No Participant Found for &ldquo;{notFoundQuery}&rdquo;
                </h3>
                <p className="text-sm text-rose-800 mt-0.5">
                  Verify the Bib ID or Mobile Number against the uploaded Excel sheet.
                </p>
              </div>
            </div>
          )}

          {/* Multiple Matches Picker (e.g. shared mobile number) */}
          {lookupResult &&
            !selectedRunner &&
            (lookupResult.exactMatches.length > 1 || lookupResult.suggestions.length > 0) && (
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {lookupResult.exactMatches.length > 1
                      ? `${lookupResult.exactMatches.length} Runners Registered with This Number — Select Runner`
                      : `Matching Suggestions (${lookupResult.suggestions.length})`}
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(lookupResult.exactMatches.length > 1
                    ? lookupResult.exactMatches
                    : lookupResult.suggestions
                  ).map((p) => {
                    const claimed = isMeal ? p.mealClaimed : p.jerseyClaimed;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectRunnerAndCheck(p)}
                        className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
                          claimed
                            ? 'border-rose-200 bg-rose-50/50 hover:border-rose-400'
                            : 'border-slate-200 hover:border-slate-900 bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-code font-extrabold text-base text-slate-900">
                            BIB #{p.bibId}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                              claimed
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {claimed ? 'Already Claimed' : 'Pending'}
                          </span>
                        </div>
                        <p className="font-bold text-slate-900 mt-1">{p.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {p.category} • Size {p.jerseySize} • {p.mobile}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Selected Runner Card */}
          {selectedRunner && (
            <div
              className={`bg-white rounded-2xl border-2 shadow-lg overflow-hidden transition ${
                showAlreadyClaimedWarning
                  ? 'border-rose-500 ring-4 ring-rose-500/15'
                  : isJustClaimedHere
                    ? 'border-emerald-500 ring-4 ring-emerald-500/15'
                    : 'border-slate-900'
              }`}
            >
              {/* ALREADY CLAIMED UNMISTAKABLE WARNING BANNER (only when previously claimed, never on first-time issue) */}
              {showAlreadyClaimedWarning && (
                <div className="bg-gradient-to-r from-rose-600 via-red-600 to-amber-600 text-white p-5 animate-shake-alert">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="p-2.5 rounded-xl bg-white/20 shrink-0">
                        <AlertOctagon className="w-8 h-8 text-white" />
                      </div>
                      <div>
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/25 text-xs font-extrabold tracking-wider uppercase mb-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          ALREADY CLAIMED WARNING
                        </div>
                        <h3 className="font-display text-xl font-extrabold leading-tight">
                          {isMeal ? 'Meal' : 'Jersey'} has ALREADY been distributed to Bib #
                          {selectedRunner.bibId}!
                        </h3>
                        <p className="text-sm text-white/90 mt-1">
                          Claimed at{' '}
                          <strong>
                            {(isMeal
                              ? selectedRunner.mealCounterName
                              : selectedRunner.jerseyCounterName) || 'Unknown Counter'}
                          </strong>
                          {(isMeal ? selectedRunner.mealOperator : selectedRunner.jerseyOperator)
                            ? ` (by ${
                                isMeal
                                  ? selectedRunner.mealOperator
                                  : selectedRunner.jerseyOperator
                              })`
                            : ''}{' '}
                          on{' '}
                          <strong>
                            {formatDateTime(
                              isMeal
                                ? selectedRunner.mealClaimedAt
                                : selectedRunner.jerseyClaimedAt
                            )}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleClaim(selectedRunner)}
                      disabled={claiming}
                      className="px-4 py-2 rounded-xl bg-black/25 hover:bg-black/40 border border-white/30 text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
                    >
                      Log Duplicate Attempt
                    </button>
                  </div>
                </div>
              )}

              {/* Success Confirmation Banner */}
              {!isAlreadyClaimed && claimBanner?.type === 'revoked' && (
                <div className="bg-amber-500 text-white px-5 py-3 flex items-center gap-2 text-sm font-bold">
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    Previous claim was revoked. Runner is now eligible for {isMeal ? 'Meal' : 'Jersey'} issue.
                  </span>
                </div>
              )}

              {isJustClaimedHere && (
                <div className="bg-emerald-600 text-white px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-sm font-extrabold">
                    <Sparkles className="w-5 h-5" />
                    <span>
                      CONFIRMED! {claimBanner.distributionType === 'meal' ? 'Meal' : 'Jersey'} issued to Bib #
                      {selectedRunner.bibId} at {claimBanner.counterName}.
                    </span>
                  </div>
                  <span className="text-xs font-semibold bg-white/20 px-2.5 py-1 rounded-lg">
                    Just now
                  </span>
                </div>
              )}

              {/* Runner Profile Details */}
              <div className="p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-900 text-white font-mono-code text-base font-extrabold">
                        <Hash className="w-4 h-4 text-orange-400" />
                        {selectedRunner.bibId}
                      </span>
                      <span className="px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-extrabold uppercase">
                        {selectedRunner.category || 'General'}
                      </span>
                      {selectedRunner.gender && (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                          {selectedRunner.gender}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                      {selectedRunner.name}
                    </h3>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-mono-code font-semibold">
                        <Phone className="w-4 h-4 text-slate-400" />
                        {selectedRunner.mobile || 'No mobile'}
                      </span>
                      {selectedRunner.email && <span>{selectedRunner.email}</span>}
                    </div>
                  </div>

                  {/* Hero Entitlement Box (Size or Meal Type) */}
                  <div
                    className={`rounded-2xl px-6 py-4 text-center border-2 shrink-0 ${
                      isMeal
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : 'bg-orange-50 border-orange-200 text-orange-950'
                    }`}
                  >
                    <p className="text-[11px] font-extrabold uppercase tracking-wider opacity-75">
                      {isMeal ? 'Meal Preference' : 'Jersey Size'}
                    </p>
                    <p className="font-display text-3xl sm:text-4xl font-extrabold mt-0.5">
                      {isMeal ? selectedRunner.mealType || 'Standard' : selectedRunner.jerseySize}
                    </p>
                  </div>
                </div>

                {/* Extra Excel Columns if present */}
                {selectedRunner.extra && Object.keys(selectedRunner.extra).length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    {Object.entries(selectedRunner.extra).map(([k, v]) => (
                      <span
                        key={k}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-700"
                      >
                        <strong className="text-slate-900">{k}:</strong> {String(v)}
                      </span>
                    ))}
                  </div>
                )}

                {/* Both Jersey & Meal Entitlement Status Pills */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div
                    className={`p-3.5 rounded-xl border flex items-center justify-between ${
                      selectedRunner.jerseyClaimed
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Shirt
                        className={`w-5 h-5 ${
                          selectedRunner.jerseyClaimed ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-bold text-slate-500">
                          JERSEY (Size {selectedRunner.jerseySize})
                        </p>
                        <p className="text-sm font-extrabold text-slate-900">
                          {selectedRunner.jerseyClaimed
                            ? `Claimed • ${selectedRunner.jerseyCounterName || ''}`
                            : 'Not Claimed Yet'}
                        </p>
                      </div>
                    </div>
                    {selectedRunner.jerseyClaimed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Clock className="w-5 h-5 text-amber-500" />
                    )}
                  </div>

                  <div
                    className={`p-3.5 rounded-xl border flex items-center justify-between ${
                      selectedRunner.mealClaimed
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Utensils
                        className={`w-5 h-5 ${
                          selectedRunner.mealClaimed ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-bold text-slate-500">
                          MEAL ({selectedRunner.mealType || 'Standard'})
                        </p>
                        <p className="text-sm font-extrabold text-slate-900">
                          {selectedRunner.mealClaimed
                            ? `Claimed • ${selectedRunner.mealCounterName || ''}`
                            : 'Not Claimed Yet'}
                        </p>
                      </div>
                    </div>
                    {selectedRunner.mealClaimed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Clock className="w-5 h-5 text-amber-500" />
                    )}
                  </div>
                </div>

                {/* Primary Action Bar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                  {!isAlreadyClaimed ? (
                    <button
                      type="button"
                      disabled={claiming}
                      onClick={() => handleClaim(selectedRunner)}
                      className={`flex-1 py-4 px-6 rounded-xl text-white font-display font-extrabold text-lg shadow-lg flex items-center justify-center gap-2.5 transition cursor-pointer ${
                        isMeal
                          ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25'
                          : 'bg-orange-600 hover:bg-orange-700 shadow-orange-600/25'
                      }`}
                    >
                      <UserCheck className="w-6 h-6" />
                      <span>
                        {claiming
                          ? 'Processing...'
                          : isMeal
                            ? `CONFIRM & ISSUE MEAL (${selectedRunner.mealType || 'Standard'})`
                            : `CONFIRM & ISSUE JERSEY (Size ${selectedRunner.jerseySize})`}
                      </span>
                    </button>
                  ) : isJustClaimedHere ? (
                    <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                      <span className="text-sm font-bold text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {isMeal ? 'Meal' : 'Jersey'} issued successfully. Ready for next runner.
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={handleRevoke}
                        className="px-3.5 py-2 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Undo / Revoke</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-3 bg-rose-50 border border-rose-200 rounded-xl p-3.5">
                      <span className="text-sm font-bold text-rose-900">
                        Issuance blocked to prevent duplicate distribution.
                      </span>
                      <button
                        type="button"
                        onClick={handleRevoke}
                        className="px-3.5 py-2 rounded-lg bg-white border border-rose-300 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Revoke Claim (Admin Undo)</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={clearLookup}
                    className="px-5 py-4 rounded-xl border border-slate-200 hover:bg-slate-50 font-bold text-sm text-slate-700 cursor-pointer"
                  >
                    Next Runner
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Station Live Feed & Quick Counters Summary */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-base text-slate-900">
                {selectedCounter?.name || 'Counter'} Recent Scans
              </h3>
              <MapPin className="w-4 h-4 text-slate-400" />
            </div>

            {counterRecentLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                No scans processed at this counter yet.
              </p>
            ) : (
              <div className="space-y-2">
                {counterRecentLogs.map((l) => {
                  const isWarn = l.action === 'duplicate_warning';
                  return (
                    <div
                      key={l.id}
                      className={`p-3 rounded-xl border text-xs ${
                        isWarn
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : 'bg-slate-50 border-slate-200/70 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span>
                          #{l.bib_id} • {l.participant_name}
                        </span>
                        <span className="text-[10px] opacity-70">
                          {formatRelativeTime(l.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 opacity-80">
                        {isWarn
                          ? `⚠️ Blocked duplicate ${l.distribution_type}`
                          : l.action === 'revoked'
                            ? `↩ Revoked ${l.distribution_type}`
                            : `✓ Issued ${l.distribution_type} (${l.details})`}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-slate-900 text-white rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="font-display font-bold text-sm uppercase tracking-wider text-slate-300">
              Live Event Totals
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white/10 rounded-xl p-3">
                <p className="text-[11px] text-orange-300 font-bold">JERSEYS</p>
                <p className="font-display text-2xl font-extrabold mt-0.5">
                  {stats.totals.jerseyClaimed}
                  <span className="text-xs font-normal text-slate-300">
                    /{stats.totals.totalParticipants}
                  </span>
                </p>
              </div>
              <div className="bg-white/10 rounded-xl p-3">
                <p className="text-[11px] text-emerald-300 font-bold">MEALS</p>
                <p className="font-display text-2xl font-extrabold mt-0.5">
                  {stats.totals.mealClaimed}
                  <span className="text-xs font-normal text-slate-300">
                    /{stats.totals.totalParticipants}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
