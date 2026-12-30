'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useCrm } from '@/context/CrmContext';
import { formatDateIST, formatTimeOnlyIST } from '@/utils/timezone';
import { Monitor, RefreshCw } from 'lucide-react';

export default function SecurityActivitySettings() {
  const { currentRole, getLoginLogoutActivity } = useCrm();
  const isAdmin = currentRole === 'ADMIN';

  const [loginActivity, setLoginActivity] = useState([]);
  const [loginActivityLoading, setLoginActivityLoading] = useState(false);

  const loadLoginActivity = useCallback(async () => {
    if (!isAdmin || !getLoginLogoutActivity) return;
    setLoginActivityLoading(true);
    try {
      const rows = await getLoginLogoutActivity();
      setLoginActivity(Array.isArray(rows) ? rows : []);
    } catch {
      setLoginActivity([]);
    } finally {
      setLoginActivityLoading(false);
    }
  }, [isAdmin, getLoginLogoutActivity]);

  useEffect(() => {
    if (isAdmin) {
      loadLoginActivity();
    } else {
      setLoginActivity([]);
    }
  }, [isAdmin, loadLoginActivity]);

  if (!isAdmin) return null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Monitor className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <span>Login / Logout Activity</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                Admin Only
              </span>
            </h2>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              Authentication session logs in IST (Asia/Kolkata). Separate from attendance check-in/check-out. IP address indicates network origin, not physical location.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadLoginActivity}
          disabled={loginActivityLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loginActivityLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4 whitespace-nowrap">Employee</th>
              <th className="py-3 px-4 whitespace-nowrap">Login Date</th>
              <th className="py-3 px-4 whitespace-nowrap">Login Time</th>
              <th className="py-3 px-4 whitespace-nowrap">Login IP</th>
              <th className="py-3 px-4 whitespace-nowrap">Logout Date</th>
              <th className="py-3 px-4 whitespace-nowrap">Logout Time</th>
              <th className="py-3 px-4 whitespace-nowrap">Logout IP</th>
              <th className="py-3 px-4 whitespace-nowrap">Device</th>
              <th className="py-3 px-4 whitespace-nowrap">Browser</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
            {loginActivityLoading ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-slate-400 font-medium">
                  Loading login/logout activity...
                </td>
              </tr>
            ) : loginActivity.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-slate-400 font-medium">
                  No login/logout activity records found.
                </td>
              </tr>
            ) : (
              loginActivity.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-bold text-slate-900">{row.employeeName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {row.employeeCode || row.userId || '—'}
                    </div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                    {formatDateIST(row.loginAtUtc)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-bold text-slate-900">
                    {formatTimeOnlyIST(row.loginAtUtc)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                    {row.loginIp || <span className="text-slate-400 italic font-sans">Unavailable</span>}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                    {row.logoutAtUtc ? formatDateIST(row.logoutAtUtc) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Active Session
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-700">
                    {row.logoutAtUtc ? formatTimeOnlyIST(row.logoutAtUtc) : '—'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                    {row.logoutAtUtc
                      ? row.logoutIp || <span className="text-slate-400 italic font-sans">Unavailable</span>
                      : '—'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                    {row.device || 'Unknown Device'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                    {row.browser || 'Unknown Browser'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
