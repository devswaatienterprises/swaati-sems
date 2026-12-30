'use client';

import React, { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import EndOfDayTaskModal from './EndOfDayTaskModal';
import { useCrm } from '@/context/CrmContext';
import { ShieldAlert, LayoutDashboard, Loader2, WifiOff, RefreshCw } from 'lucide-react';
import Link from 'next/link';

export default function Shell({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const {
    currentRole,
    hasPermission,
    isAuthenticated,
    isLoadingAuth,
    sessionCheckError,
    retryAuthCheck,
    isEndOfDayModalOpen,
    endOfDayTasks,
    closeEndOfDayModal,
    submitEndOfDayCheckOut,
    t,
  } = useCrm();

  React.useEffect(() => {
    if (!isLoadingAuth && !sessionCheckError && !isAuthenticated) {
      router.push('/');
    }
  }, [isLoadingAuth, sessionCheckError, isAuthenticated, router]);

  // Show loading screen while restoring/validating session on refresh
  if (isLoadingAuth) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-900 text-slate-200 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
        <p className="text-xs font-semibold tracking-wide text-slate-300">
          Verifying your session...
        </p>
      </div>
    );
  }

  // Temporary server/DB/network outage — preserve session and let user retry
  if (sessionCheckError && !isAuthenticated) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-900 p-4">
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-8 max-w-md w-full text-center shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto mb-4">
            <WifiOff className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-white mb-2">
            Connection Temporarily Unavailable
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed mb-6">
            {sessionCheckError}
          </p>
          <button
            type="button"
            onClick={() => retryAuthCheck && retryAuthCheck()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold shadow-lg shadow-blue-600/20 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry Connection</span>
          </button>
        </div>
      </div>
    );
  }

  // Do not render protected UI before redirect completes
  if (!isAuthenticated) {
    return null;
  }

  // Map route to permission key
  const routePermissionMap = {
    '/dashboard': 'dashboard',
    '/employees': 'adminOnly',
    '/attendance': 'attendance',
    '/leave': 'leave',
    '/tasks': 'tasks',
    '/leads': 'leads',
    '/products': 'products',
    '/reports': 'reports',
    '/notifications': 'notifications',
    '/messages': 'messaging',
    '/settings': null, // allowed for all (my profile)
  };

  const getRoutePermissionKey = () => {
    for (const [route, perm] of Object.entries(routePermissionMap)) {
      if (pathname === route || pathname.startsWith(route + '/')) {
        return perm;
      }
    }
    return null;
  };

  const requiredPerm = getRoutePermissionKey();
  const isAuthorized =
    currentRole === 'ADMIN' ||
    !requiredPerm ||
    (requiredPerm !== 'adminOnly' && hasPermission(requiredPerm));

  return (
    <div className="h-screen w-full flex overflow-hidden bg-slate-100">
      {/* Sidebar Navigation */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden bg-slate-50">
        <TopBar onOpenSidebar={() => setSidebarOpen(true)} />

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-8 w-full">
          <div className="max-w-7xl w-full mx-auto">
            {!isAuthorized ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 md:p-12 text-center shadow-xs max-w-xl mx-auto my-12">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto mb-4">
                  <ShieldAlert className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-bold text-slate-800 tracking-tight mb-2">
                  Access Restricted
                </h2>
                <p className="text-sm text-slate-600 font-medium mb-6">
                  {t('permission_denied')} {t('access_restricted')}
                </p>
                <div className="flex items-center justify-center gap-3">
                  <Link
                    href="/dashboard"
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-2"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Return to Dashboard</span>
                  </Link>
                </div>
              </div>
            ) : (
              children
            )}
          </div>
        </main>
      </div>

      {/* End-of-Day Task Check Modal on Check Out */}
      <EndOfDayTaskModal
        isOpen={isEndOfDayModalOpen}
        tasks={endOfDayTasks}
        onClose={closeEndOfDayModal}
        onSubmit={submitEndOfDayCheckOut}
      />
    </div>
  );
}
