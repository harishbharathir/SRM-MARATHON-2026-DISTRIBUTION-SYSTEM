import React from 'react';
import {
  Activity,
  LayoutDashboard,
  ScanBarcode,
  Users,
  ShieldCheck,
  Shirt,
  Utensils,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useDistribution } from '../context/DistributionContext';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Live Dashboard', icon: LayoutDashboard },
  { id: 'counter', label: 'Counter Desk', icon: ScanBarcode },
  { id: 'directory', label: 'Participants', icon: Users },
  { id: 'admin', label: 'Admin & Reports', icon: ShieldCheck },
];

export default function Navbar() {
  const {
    activeView,
    setActiveView,
    connected,
    settings,
    presence,
    switchGlobalMode,
    updateAppSettings,
  } = useDistribution();

  const isMeal = settings.activeMode === 'meal';

  const handleModeToggle = async (nextMode) => {
    if (nextMode === settings.activeMode) return;
    await switchGlobalMode(nextMode);
  };

  const toggleSound = () => {
    updateAppSettings({ soundEnabled: !settings.soundEnabled });
  };

  return (
    <header className="sticky top-0 z-40 bg-slate-950 text-white border-b border-slate-800 shadow-lg">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-orange-500 via-rose-500 to-amber-500 flex items-center justify-center shadow-md shadow-orange-500/25 shrink-0">
              <Activity className="w-5 h-5 text-white stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display font-extrabold text-lg tracking-tight text-white">
                  {settings.eventName || 'SRM RUN 6.0'}
                </span>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-500/20 text-orange-300 border border-orange-500/30">
                  LIVE OPS
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                Jersey &amp; Meal Distribution System
              </p>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 order-3 lg:order-2 w-full lg:w-auto overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Mode Switcher + Sound + Socket Status */}
          <div className="flex items-center gap-2.5 order-2 lg:order-3">
            {/* Global Distribution Mode Switcher */}
            <div
              className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-800"
              title="Switch Global Distribution Type (Syncs all connected counters in real time)"
            >
              <button
                onClick={() => handleModeToggle('jersey')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  !isMeal
                    ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Shirt className="w-3.5 h-3.5" />
                <span>Jersey</span>
              </button>
              <button
                onClick={() => handleModeToggle('meal')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  isMeal
                    ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Utensils className="w-3.5 h-3.5" />
                <span>Meal</span>
              </button>
            </div>

            <button
              onClick={toggleSound}
              title={settings.soundEnabled ? 'Sound Alerts ON' : 'Sound Alerts OFF'}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer"
            >
              {settings.soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>

            <div
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border ${
                connected
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
              }`}
            >
              {connected ? (
                <>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                  </span>
                  <Wifi className="w-3.5 h-3.5 hidden sm:inline" />
                  <span>LIVE</span>
                  <span className="text-emerald-200/80 hidden sm:inline">({presence.totalClients})</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>OFFLINE</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
