import React from 'react';
import { DistributionProvider, useDistribution } from './context/DistributionContext';
import Navbar from './components/Navbar';
import ToastStack from './components/ToastStack';
import DashboardView from './components/DashboardView';
import CounterView from './components/CounterView';
import DirectoryView from './components/DirectoryView';
import AdminView from './components/AdminView';

function MainShell() {
  const { loading, activeView } = useDistribution();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {loading ? (
          <div className="py-24 text-center space-y-3">
            <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-semibold text-slate-500">
              Connecting to SRM RUN 6.0 Real-Time Hub...
            </p>
          </div>
        ) : (
          <>
            {activeView === 'dashboard' && <DashboardView />}
            {activeView === 'counter' && <CounterView />}
            {activeView === 'directory' && <DirectoryView />}
            {activeView === 'admin' && <AdminView />}
          </>
        )}
      </main>
      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <DistributionProvider>
      <MainShell />
    </DistributionProvider>
  );
}
