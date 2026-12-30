'use client';

import React, { useState, useMemo } from 'react';
import { useCrm } from '@/context/CrmContext';
import {
  formatHolidayDateDisplay,
  getDayName,
  isSundayDate,
  isValidDateKey,
} from '@/utils/holidays';
import {
  CalendarDays,
  Plus,
  Edit2,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';

export default function HolidayCalendarSettings({ readOnly = false }) {
  const { currentRole, holidays = [], addHoliday, updateHoliday, deleteHoliday } = useCrm();
  const isAdmin = !readOnly && currentRole === 'ADMIN';

  const availableYears = useMemo(() => {
    const years = new Set(['2027']);
    holidays.forEach((h) => {
      if (typeof h?.date === 'string' && /^\d{4}/.test(h.date)) {
        years.add(h.date.slice(0, 4));
      }
    });
    return Array.from(years).sort();
  }, [holidays]);

  const [selectedYear, setSelectedYear] = useState('2027');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [formDate, setFormDate] = useState('2027-01-01');
  const [formName, setFormName] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState('');

  const filteredHolidays = useMemo(() => {
    if (selectedYear === 'ALL') return holidays;
    return holidays.filter((h) => h.date?.startsWith(`${selectedYear}-`));
  }, [holidays, selectedYear]);

  const sundayOverlapCount = filteredHolidays.filter((h) => h.isSunday || isSundayDate(h.date)).length;

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const openAddModal = () => {
    if (!isAdmin) return;
    setEditingHoliday(null);
    setFormDate(selectedYear !== 'ALL' ? `${selectedYear}-01-01` : '2027-01-01');
    setFormName('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (holiday) => {
    if (!isAdmin) return;
    setEditingHoliday(holiday);
    setFormDate(holiday.date);
    setFormName(holiday.name);
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    const trimmedName = formName.trim();
    if (!isValidDateKey(formDate)) {
      setFormError('Please select a valid date.');
      return;
    }
    if (!trimmedName) {
      setFormError('Please enter a holiday name.');
      return;
    }
    const duplicate = holidays.some(
      (h) => h.date === formDate && (!editingHoliday || h.id !== editingHoliday.id)
    );
    if (duplicate) {
      setFormError(`A holiday is already registered on ${formDate}. Duplicate dates are not allowed.`);
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const res = editingHoliday
        ? await updateHoliday(editingHoliday.id, { date: formDate, name: trimmedName })
        : await addHoliday({ date: formDate, name: trimmedName });
      if (!res?.success) {
        setFormError(res?.message || 'Failed to save holiday.');
      } else {
        setModalOpen(false);
        showToast(editingHoliday ? 'Holiday updated successfully.' : 'Holiday added successfully.');
      }
    } catch (err) {
      setFormError(err?.message || 'Failed to save holiday.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (holiday) => {
    if (!isAdmin) return;
    if (!window.confirm(`Delete holiday "${holiday.name}" (${holiday.date})?`)) return;
    const res = await deleteHoliday(holiday.id);
    if (res?.success) {
      showToast('Holiday deleted successfully.');
    } else {
      alert(res?.message || 'Failed to delete holiday.');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden text-xs">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Add / Edit Holiday Modal (Admin Only) */}
      {isAdmin && modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-800 text-sm">
                  {editingHoliday ? 'Edit Holiday' : 'Add Holiday'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-[11px] font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => {
                    setFormError('');
                    setFormDate(e.target.value);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
                {isValidDateKey(formDate) && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Day: <strong className="text-slate-700">{getDayName(formDate)}</strong>
                    {isSundayDate(formDate) && (
                      <span className="ml-1.5 text-purple-700 font-semibold">
                        (Also Sunday — counted once in reports)
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Holiday Name *</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => {
                    setFormError('');
                    setFormName(e.target.value);
                  }}
                  placeholder="e.g. Republic Day"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
                >
                  {submitting ? 'Saving...' : editingHoliday ? 'Save Changes' : 'Add Holiday'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <span>Holiday Calendar</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                {filteredHolidays.length} Holidays
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              Official company holidays excluded from leave deductions and working-day counts.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
          >
            <option value="ALL">All Years</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-bold cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Holiday</span>
            </button>
          )}
        </div>
      </div>

      {/* Sunday overlap informational note */}
      {sundayOverlapCount > 0 && (
        <div className="px-5 py-2.5 bg-purple-50/70 border-b border-purple-100 text-[11px] text-purple-900 font-medium flex items-center gap-2">
          <Info className="w-3.5 h-3.5 text-purple-600 shrink-0" />
          <span>
            {sundayOverlapCount} holiday{sundayOverlapCount === 1 ? '' : 's'} fall{sundayOverlapCount === 1 ? 's' : ''} on Sunday (weekly off). Counted only once in monthly working-day and leave calculations.
          </span>
        </div>
      )}

      {/* Holiday Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
            <tr>
              <th className="py-3 px-4 whitespace-nowrap">#</th>
              <th className="py-3 px-4 whitespace-nowrap">Date</th>
              <th className="py-3 px-4 whitespace-nowrap">Day</th>
              <th className="py-3 px-4">Holiday Name</th>
              {isAdmin && <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
            {filteredHolidays.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 5 : 4} className="py-10 text-center text-slate-400">
                  No holidays registered for {selectedYear === 'ALL' ? 'any year' : selectedYear}.
                </td>
              </tr>
            ) : (
              filteredHolidays.map((h, idx) => {
                const isSun = Boolean(h.isSunday || isSundayDate(h.date));
                return (
                  <tr key={h.id || h.date} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                      {formatHolidayDateDisplay(h.date)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={isSun ? 'font-bold text-purple-700' : 'text-slate-600'}>
                        {h.dayOfWeek || getDayName(h.date)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-800">{h.name}</span>
                        {isSun && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Also Sunday · counted once
                          </span>
                        )}
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(h)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                            title="Edit holiday"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(h)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title="Delete holiday"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
