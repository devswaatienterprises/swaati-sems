'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Shell from '@/components/Shell';
import { useCrm } from '@/context/CrmContext';
import { parseShiftTimeToMinutes } from '@/utils/attendanceIndicators';
import DepartmentSettings from '@/components/settings/DepartmentSettings';
import RoleSettings from '@/components/settings/RoleSettings';
import SecurityActivitySettings from '@/components/settings/SecurityActivitySettings';
import HolidayCalendarSettings from '@/components/settings/HolidayCalendarSettings';
import {
  Settings as SettingsIcon,
  Clock,
  Building2,
  CalendarDays,
  Shield,
  ShieldCheck,
  User,
  Save,
  CheckCircle2,
} from 'lucide-react';

function SettingsTabSync({ onTab }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'holidays') onTab('holidays');
  }, [searchParams, onTab]);
  return null;
}

export default function SettingsPage() {
  const {
    currentRole,
    currentUser,
    systemSettings,
    updateSystemSettings,
    auditLogs,
    t,
  } = useCrm();

  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'holidays' | 'departments' | 'roles' | 'timing' | 'security'
  const [officeStartTime, setOfficeStartTime] = useState(systemSettings.officeStartTime || '10:00 AM');
  const [gracePeriod, setGracePeriod] = useState(systemSettings.gracePeriodMinutes ?? 20);
  const [isSavingTiming, setIsSavingTiming] = useState(false);
  const [timingError, setTimingError] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  useEffect(() => {
    if (systemSettings?.officeStartTime) {
      setOfficeStartTime(systemSettings.officeStartTime);
    }
    if (systemSettings?.gracePeriodMinutes !== undefined && systemSettings?.gracePeriodMinutes !== null) {
      setGracePeriod(systemSettings.gracePeriodMinutes);
    }
  }, [systemSettings?.officeStartTime, systemSettings?.gracePeriodMinutes]);

  const handleSaveTiming = async (e) => {
    e.preventDefault();
    setTimingError('');

    const trimmedStart = String(officeStartTime || '').trim();
    if (!trimmedStart || parseShiftTimeToMinutes(trimmedStart, -1) < 0) {
      setTimingError('Please enter a valid Office Start Time (e.g. 09:30 AM, 10:00 AM, or 09:30).');
      return;
    }

    const payload = { officeStartTime: trimmedStart };
    const savedGraceStr = String(systemSettings?.gracePeriodMinutes ?? '').trim();
    const currentGraceStr = String(gracePeriod ?? '').trim();

    if (currentGraceStr !== savedGraceStr) {
      const parsedGrace = Number(currentGraceStr);
      if (!Number.isFinite(parsedGrace) || parsedGrace < 0 || !Number.isInteger(parsedGrace)) {
        setTimingError('Grace Period must be a non-negative whole number of minutes.');
        return;
      }
      payload.gracePeriodMinutes = parsedGrace;
    }

    setIsSavingTiming(true);
    try {
      const res = await updateSystemSettings(payload);
      if (res?.success) {
        setToastMessage('Office start time & attendance rules updated successfully!');
        setTimeout(() => setToastMessage(''), 4000);
      } else {
        setTimingError(res?.message || 'Failed to save Office Shift Timing settings.');
      }
    } catch (err) {
      setTimingError(err?.message || 'Failed to save Office Shift Timing settings.');
    } finally {
      setIsSavingTiming(false);
    }
  };

  return (
    <Shell>
      <Suspense fallback={null}>
        <SettingsTabSync onTab={setActiveTab} />
      </Suspense>
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <SettingsIcon className="w-6 h-6 text-slate-700" />
            <span>{t('settings.title', 'System & Profile Settings')}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {t('settings.subtitle', 'Manage departments, role SOP recurring tasks, working hours, and profile settings.')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Navigation */}
        <div className="lg:col-span-1 space-y-1 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs h-fit text-xs font-bold">
          <button
            onClick={() => setActiveTab('profile')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 transition-colors ${
              activeTab === 'profile' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <User className="w-4 h-4" />
            <span>{t('settings.my_profile', 'My Profile')}</span>
          </button>

          <button
            onClick={() => setActiveTab('holidays')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 transition-colors ${
              activeTab === 'holidays' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            <span>Holiday Calendar</span>
          </button>

          {currentRole === 'ADMIN' && (
            <>
              <button
                onClick={() => setActiveTab('departments')}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 transition-colors ${
                  activeTab === 'departments' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>{t('settings.departments_tab', 'Departments')}</span>
              </button>

              <button
                onClick={() => setActiveTab('roles')}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 transition-colors ${
                  activeTab === 'roles' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span>{t('settings.roles_tab', 'Roles & SOP Tasks')}</span>
              </button>

              <button
                onClick={() => setActiveTab('timing')}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 transition-colors ${
                  activeTab === 'timing' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{t('settings.office_timing', 'Office Shift Timing')}</span>
              </button>

              <button
                onClick={() => setActiveTab('security')}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 transition-colors ${
                  activeTab === 'security' ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t('settings.security_activity', 'Security & Activity')}</span>
              </button>
            </>
          )}
        </div>

        {/* Right Content Panels */}
        <div className="lg:col-span-3">
          {/* TAB 1: PROFILE */}
          {activeTab === 'profile' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4 text-xs">
              <h3 className="font-bold text-slate-800 text-sm pb-2 border-b border-slate-100">
                {t('settings.personal_details', 'Personal Profile Details')}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.full_name', 'Full Name')}</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser.name}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-semibold cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.login_user_id', 'Login User ID')}</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser.userId}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-blue-700 font-mono font-bold cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.official_email', 'Official Email')}</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser.email}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-semibold cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.mobile_phone', 'Mobile Phone')}</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser.mobile}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-semibold cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.department', 'Department')}</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser.department}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-semibold cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.designation', 'Designation')}</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser.designation}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-semibold cursor-not-allowed"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB: HOLIDAY CALENDAR (Admin: CRUD, Employee: Read-Only) */}
          {activeTab === 'holidays' && <HolidayCalendarSettings />}

          {/* TAB 2: DEPARTMENTS (Admin Only) */}
          {activeTab === 'departments' && currentRole === 'ADMIN' && <DepartmentSettings />}

          {/* TAB 3: ROLES & RECURRING TASKS (Admin Only) */}
          {activeTab === 'roles' && currentRole === 'ADMIN' && <RoleSettings />}

          {/* TAB 2: TIMING CONFIGURATION (Admin Only) */}
          {activeTab === 'timing' && currentRole === 'ADMIN' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4 text-xs">
              <div className="pb-2 border-b border-slate-100">
                <h3 className="font-bold text-slate-800 text-sm">
                  {t('settings.timing_title', 'Configurable Working Hours & Late Arrival Settings')}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {t('settings.timing_subtitle', 'Team members checking in after the configured start time are automatically flagged as Late and their late minutes calculated.')}
                </p>
              </div>

              <form onSubmit={handleSaveTiming} className="space-y-4 max-w-md">
                {timingError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                    {timingError}
                  </div>
                )}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.office_start_time', 'Office Start Time')} *</label>
                  <input
                    type="text"
                    required
                    value={officeStartTime}
                    onChange={(e) => setOfficeStartTime(e.target.value)}
                    placeholder="e.g. 10:00 AM or 09:30 AM"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Example: 10:00 AM, 09:30 AM, 09:00 AM</p>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('settings.grace_period', 'Grace Period (Minutes)')}</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={gracePeriod}
                    onChange={(e) => setGracePeriod(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Buffer before late flag triggers (Default: 20 mins)</p>
                </div>

                <button
                  type="submit"
                  disabled={isSavingTiming}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold rounded-lg shadow-sm shadow-blue-600/20 flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingTiming ? 'Saving...' : t('settings.save_timing', 'Save Timing Configuration')}</span>
                </button>
              </form>
            </div>
          )}
          {/* TAB 5: SECURITY & ACTIVITY (Admin Only) */}
          {activeTab === 'security' && currentRole === 'ADMIN' && <SecurityActivitySettings />}
        </div>
      </div>
    </Shell>
  );
}
