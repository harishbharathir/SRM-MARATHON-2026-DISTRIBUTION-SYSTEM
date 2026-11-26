import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { apiJson } from '../lib/format';
import { playModeSwitchTone } from '../lib/audio';

const DistributionContext = createContext(null);

const EMPTY_STATS = {
  totals: {
    totalParticipants: 0,
    jerseyClaimed: 0,
    jerseyPending: 0,
    jerseyRate: 0,
    mealClaimed: 0,
    mealPending: 0,
    mealRate: 0,
    duplicateWarnings: 0,
  },
  bySize: [],
  byCategory: [],
  byMealType: [],
  byCounter: [],
  timeline: [],
};

export function DistributionProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [settings, setSettings] = useState({
    activeMode: 'jersey',
    eventName: 'SRM RUN 6.0',
    eventSubtitle: 'Official Marathon Kit & Refreshment Hub',
    pinEnabled: false,
    soundEnabled: true,
  });
  const [counters, setCounters] = useState([]);
  const [stats, setStats] = useState(EMPTY_STATS);
  const [logs, setLogs] = useState([]);
  const [presence, setPresence] = useState({ totalClients: 0, clients: [], byCounter: {} });
  const [networkUrls, setNetworkUrls] = useState([]);
  const [toasts, setToasts] = useState([]);

  const [activeView, setActiveView] = useState(() => localStorage.getItem('srm_view') || 'dashboard');
  const [selectedCounterId, setSelectedCounterIdState] = useState(() => {
    const saved = localStorage.getItem('srm_counter_id');
    return saved ? Number(saved) : null;
  });
  const [operatorName, setOperatorNameState] = useState(() => localStorage.getItem('srm_operator') || 'Volunteer');
  const [stationModeOverride, setStationModeOverrideState] = useState(
    () => localStorage.getItem('srm_station_mode') || 'follow'
  );

  const socketRef = useRef(null);
  const soundEnabledRef = useRef(true);
  soundEnabledRef.current = settings.soundEnabled;

  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, ...toast }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setSelectedCounterId = useCallback((id) => {
    const num = id ? Number(id) : null;
    setSelectedCounterIdState(num);
    if (num) localStorage.setItem('srm_counter_id', String(num));
    else localStorage.removeItem('srm_counter_id');
  }, []);

  const setOperatorName = useCallback((name) => {
    setOperatorNameState(name);
    localStorage.setItem('srm_operator', name);
  }, []);

  const setStationModeOverride = useCallback((mode) => {
    setStationModeOverrideState(mode);
    localStorage.setItem('srm_station_mode', mode);
  }, []);

  useEffect(() => {
    localStorage.setItem('srm_view', activeView);
  }, [activeView]);

  const fetchBootstrap = useCallback(async () => {
    try {
      const data = await apiJson('/api/bootstrap');
      setSettings(data.settings);
      setCounters(data.counters);
      setStats(data.stats);
      setLogs(data.logs);
      setPresence(data.presence);
      setNetworkUrls(data.networkUrls || []);

      // Default to first active counter if saved selection doesn't exist
      setSelectedCounterIdState((prev) => {
        if (prev && data.counters.some((c) => c.id === prev)) return prev;
        const firstActive = data.counters.find((c) => c.is_active) || data.counters[0];
        if (firstActive) {
          localStorage.setItem('srm_counter_id', String(firstActive.id));
          return firstActive.id;
        }
        return null;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  // Real-time Socket.IO connection
  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('presence:updated', (nextPresence) => {
      setPresence(nextPresence);
    });

    socket.on('stats:updated', (nextStats) => {
      setStats(nextStats);
    });

    socket.on('settings:updated', (nextSettings) => {
      setSettings(nextSettings);
    });

    socket.on('mode:changed', ({ activeMode }) => {
      if (soundEnabledRef.current) playModeSwitchTone();
      pushToast({
        type: 'info',
        title: `Switched to ${activeMode === 'meal' ? 'MEAL' : 'JERSEY'} Distribution`,
        message: `All synced counters are now distributing ${activeMode === 'meal' ? 'Meals' : 'Jerseys'}.`,
      });
    });

    socket.on('counters:updated', (nextCounters) => {
      setCounters(nextCounters);
      setSelectedCounterIdState((prev) => {
        if (prev && nextCounters.some((c) => c.id === prev)) return prev;
        return nextCounters[0]?.id || null;
      });
    });

    socket.on('claim:processed', ({ log }) => {
      if (log) {
        setLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 60));
      }
    });

    socket.on('claim:duplicate_warning', ({ log, participant, distributionType }) => {
      if (log) {
        setLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 60));
      }
      pushToast({
        type: 'warning',
        title: `Duplicate Claim Blocked (#${participant?.bibId})`,
        message: `${participant?.name} already claimed ${distributionType} earlier!`,
      });
    });

    socket.on('claim:revoked', ({ log }) => {
      if (log) {
        setLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 60));
      }
    });

    socket.on('data:imported', ({ summary, stats: nextStats }) => {
      if (nextStats) setStats(nextStats);
      apiJson('/api/logs?limit=40')
        .then(setLogs)
        .catch(() => {});
      pushToast({
        type: 'success',
        title: 'Participant List Updated',
        message: `Imported ${summary?.inserted || 0} new, ${summary?.updated || 0} updated runners.`,
      });
    });

    socket.on('data:reset', ({ scope, stats: nextStats }) => {
      if (nextStats) setStats(nextStats);
      setLogs([]);
      pushToast({
        type: 'warning',
        title: 'Data Reset Executed',
        message: `Admin cleared scope: ${scope}.`,
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [pushToast]);

  // Identify this client station to Socket.IO server
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !connected) return;
    socket.emit('client:identify', {
      counterId: activeView === 'counter' ? selectedCounterId : null,
      operatorName,
      view: activeView,
    });
  }, [connected, selectedCounterId, operatorName, activeView]);

  const selectedCounter = useMemo(
    () => counters.find((c) => c.id === selectedCounterId) || counters[0] || null,
    [counters, selectedCounterId]
  );

  // Effective distribution mode for the current counter station
  const effectiveCounterMode = useMemo(() => {
    if (stationModeOverride === 'jersey' || stationModeOverride === 'meal') {
      return stationModeOverride;
    }
    if (selectedCounter && selectedCounter.mode_override && selectedCounter.mode_override !== 'global') {
      return selectedCounter.mode_override;
    }
    return settings.activeMode;
  }, [stationModeOverride, selectedCounter, settings.activeMode]);

  const switchGlobalMode = useCallback(async (mode) => {
    const updated = await apiJson('/api/settings/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
    setSettings(updated);
    return updated;
  }, []);

  const updateAppSettings = useCallback(async (patch) => {
    const updated = await apiJson('/api/settings', {
      method: 'POST',
      body: JSON.stringify(patch),
    });
    setSettings(updated);
    return updated;
  }, []);

  const value = {
    loading,
    connected,
    settings,
    counters,
    selectedCounter,
    selectedCounterId,
    setSelectedCounterId,
    operatorName,
    setOperatorName,
    stationModeOverride,
    setStationModeOverride,
    effectiveCounterMode,
    stats,
    logs,
    setLogs,
    presence,
    networkUrls,
    activeView,
    setActiveView,
    toasts,
    pushToast,
    dismissToast,
    switchGlobalMode,
    updateAppSettings,
    fetchBootstrap,
    socket: socketRef.current,
  };

  return <DistributionContext.Provider value={value}>{children}</DistributionContext.Provider>;
}

export function useDistribution() {
  const ctx = useContext(DistributionContext);
  if (!ctx) throw new Error('useDistribution must be used within DistributionProvider');
  return ctx;
}
