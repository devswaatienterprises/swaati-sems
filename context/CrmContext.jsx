'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/utils/api';
import { translations } from '@/utils/translations';
import { getOfficeTodayDateStr, formatTimeIST, formatOfficeDateDisplay, formatDateTimeIST } from '@/utils/timezone';
import {
  DEFAULT_HOLIDAYS_2027,
  getMonthHolidayStats,
  normalizeDateKey,
  parseHolidayCalendar,
} from '@/utils/holidays';
import { DEFAULT_PERMISSIONS } from './mockData';

const CrmContext = createContext();

export function CrmProvider({ children }) {
  const router = useRouter();

  // Localization
  const [locale, setLocale] = useState('en');

  // Auth State
  const [authToken, setAuthToken] = useState(null);
  const [currentUser, setCurrentUser] = useState({
    id: '',
    realId: '',
    userId: '',
    name: '',
    email: '',
    role: '',
    department: '',
    designation: '',
    status: 'Active',
    avatar: 'SE',
    permissions: DEFAULT_PERMISSIONS,
  });
  const [currentRole, setCurrentRole] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [sessionCheckError, setSessionCheckError] = useState(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Domain State Collections (Live Database Records)
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [employeesError, setEmployeesError] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [recurringTasks, setRecurringTasks] = useState([]);
  const [leads, setLeads] = useState([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState(null);
  const [products, setProducts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [messages, setMessages] = useState([]);
  const [groups, setGroups] = useState([]);
  const [systemSettings, setSystemSettings] = useState({
    officeStartTime: '10:00 AM',
    officeEndTime: '06:30 PM',
    gracePeriodMinutes: 20,
    workingDaysPerMonth: 26,
    weeklyOffs: 4,
    companyName: 'Swaati Enterprises',
    companyEmail: 'info@swaatienterprises.in',
    companyPhone: '+91 93700 11133',
  });
  const [auditLogs, setAuditLogs] = useState([]);
  const [holidays, setHolidays] = useState(DEFAULT_HOLIDAYS_2027);
  const [checkedIn, setCheckedIn] = useState(false);
  const [isSubmittingAttendance, setIsSubmittingAttendance] = useState(false);
  const [isEndOfDayModalOpen, setIsEndOfDayModalOpen] = useState(false);
  const [endOfDayTasks, setEndOfDayTasks] = useState([]);

  // Content & Translation Management State (Database-backed)
  const [contentBundle, setContentBundle] = useState({});
  const [availableLanguages, setAvailableLanguages] = useState([
    { code: 'en', name: 'English' },
    { code: 'mr', name: 'मराठी' },
    { code: 'hi', name: 'हिंदी' },
  ]);

  // Load Content Translation Bundle from Database API
  const loadContentBundle = useCallback(async (langCode) => {
    try {
      const res = await apiRequest(`/content/bundle?lang=${langCode}`);
      if (res?.success && res.data?.bundle) {
        setContentBundle(res.data.bundle);
      }
    } catch (err) {
      console.warn('[CrmContext loadContentBundle Error]:', err);
    }
  }, []);

  // Central Translation Function with Fallback Hierarchy
  // Lookup: Database published translation -> Locale dictionary -> Default English dictionary -> Fallback / Key
  const t = useCallback(
    (key, fallback) => {
      if (contentBundle && contentBundle[key]) {
        return contentBundle[key];
      }
      return translations[locale]?.[key] || (fallback !== undefined ? fallback : (translations.en?.[key] || key));
    },
    [contentBundle, locale]
  );

  // Two-Level Granular Permission Helper
  const hasPermission = useCallback(
    (key, parentKey) => {
      if (currentRole === 'ADMIN') return true;
      if (!currentUser || !currentUser.permissions) return false;

      const parent = parentKey || (key.includes('.') ? key.split('.')[0] : key);

      // LEVEL 1: If parent module is explicitly disabled, all actions under it are denied
      if (currentUser.permissions[parent] === false) return false;
      if (parent === key) return !!currentUser.permissions[parent];

      // LEVEL 2: Sub-action permission
      const actionVal = currentUser.permissions[key];
      if (actionVal !== undefined) return !!actionVal;

      // Sensitive actions default to false if not explicitly granted
      const SENSITIVE_ACTIONS = [
        'leave.approve',
        'leave.reject',
        'attendance.approve',
        'attendance.edit',
        'attendance.view_team',
        'leave.view_team',
        'tasks.view_team',
        'tasks.delete',
        'products.create',
        'products.edit',
        'products.delete',
        'leads.delete',
        'payroll.view',
        'payroll.manage',
        'employees.create',
        'employees.edit',
        'employees.status',
        'employees.permissions',
      ];

      if (SENSITIVE_ACTIONS.includes(key)) return false;

      // Standard actions fallback to parent
      return !!currentUser.permissions[parent];
    },
    [currentRole, currentUser]
  );

  // Normalize Backend Database Models to Frontend UI Models
  const normalizeEmployee = (emp) => {
    const rawJoining = emp?.joiningDate;
    const joiningDate =
      typeof rawJoining === 'string'
        ? rawJoining.split('T')[0]
        : rawJoining instanceof Date && !isNaN(rawJoining.getTime())
        ? rawJoining.toISOString().split('T')[0]
        : '2022-01-01';
    const perms = Array.isArray(emp?.user?.permissions)
      ? emp.user.permissions.reduce((acc, p) => {
          if (p?.featureKey) acc[p.featureKey] = p.enabled;
          return acc;
        }, {})
      : DEFAULT_PERMISSIONS;
    const safeName = typeof emp?.name === 'string' ? emp.name : '';

    return {
      id: emp?.employeeCode || emp?.id,
      realId: emp?.id,
      userId: emp?.userId || emp?.email?.split('@')[0],
      name: safeName,
      email: emp?.email || '',
      mobile: emp?.mobile || '',
      role: emp?.user?.role || (emp?.department?.includes('Executive') ? 'ADMIN' : 'OPERATION_HEAD'),
      department: emp?.department || '',
      designation: emp?.designation || '',
      status: emp?.active ? 'Active' : 'Inactive',
      joiningDate,
      reportingManager: emp?.reportingManager || 'Shailendra Patil',
      avatar: emp?.avatar || safeName.split(' ').filter(Boolean).map((n) => n[0]).join('').toUpperCase() || 'SE',
      idCardType: emp?.documents?.[0]?.documentType || 'Aadhaar Card',
      idCardNumber: emp?.documents?.[0]?.documentNumber || '',
      idCardFrontUrl: emp?.documents?.[0]?.frontImagePath || null,
      idCardBackUrl: emp?.documents?.[0]?.backImagePath || null,
      permissions: perms,
    };
  };

  const normalizeAttendance = (att) => ({
    id: att.id,
    date: att.attendanceDate ? (typeof att.attendanceDate === 'string' ? att.attendanceDate.split('T')[0] : new Date(att.attendanceDate).toISOString().split('T')[0]) : (att.date ? new Date(att.date).toISOString().split('T')[0] : ''),
    employeeId: att.employee?.employeeCode || att.employeeId,
    employeeRealId: att.employee?.id || att.employeeId,
    employeeName: att.employee?.name || 'Team Member',
    department: att.employee?.department || 'Operations',
    checkIn: att.checkIn ? (typeof att.checkIn === 'string' && att.checkIn.includes('T') ? new Date(att.checkIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : att.checkIn) : '-',
    checkOut: att.checkOut ? (typeof att.checkOut === 'string' && att.checkOut.includes('T') ? new Date(att.checkOut).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : att.checkOut) : '-',
    workingMinutes: typeof att.workingMinutes === 'number' ? att.workingMinutes : 0,
    workingHours: att.workingHours ? (typeof att.workingHours === 'number' ? `${Number(att.workingHours).toFixed(1)} hrs` : att.workingHours) : (att.checkIn && (!att.checkOut || att.checkOut === '-') ? 'In Progress' : '-'),
    status:
      att.attendanceStatus === 'PRESENT' || att.status === 'Present'
        ? 'Present'
        : att.attendanceStatus === 'LATE' || att.status === 'Late'
        ? 'Late'
        : att.attendanceStatus === 'ON_LEAVE' || att.status === 'On Leave'
        ? 'On Leave'
        : att.attendanceStatus === 'HALF_DAY' || att.status === 'Half Day'
        ? 'Half Day'
        : att.attendanceStatus === 'HOLIDAY' || att.status === 'Holiday'
        ? 'Holiday'
        : att.attendanceStatus === 'WEEKLY_OFF' || att.status === 'Weekly Off'
        ? 'Weekly Off'
        : att.attendanceStatus === 'ABSENT' || att.status === 'Absent'
        ? 'Absent'
        : (att.attendanceStatus || att.status || 'Present'),
    originalStatus: att.originalStatus || null,
    isLate: !!att.isLate || att.attendanceStatus === 'LATE',
    lateMinutes: att.lateMinutes || 0,
    correctedBy: att.correctedBy || null,
    correctionReason: att.correctionReason || null,
    correctedAt: att.correctedAt || null,
    isCorrected: Boolean(att.correctedBy || att.correctionReason || att.originalStatus || att.correctedAt),
    checkInVerification: att.checkInVerification || null,
    checkOutVerification: att.checkOutVerification || null,
    checkInTimestamp: att.checkInTimestamp || null,
    checkOutTimestamp: att.checkOutTimestamp || null,
    officeStartTime: att.officeStartTime || null,
    gracePeriodMinutes: typeof att.gracePeriodMinutes === 'number' ? att.gracePeriodMinutes : null,
    graceCutoffLabel: att.graceCutoffLabel || null,
    actualWorkingMinutes: typeof att.actualWorkingMinutes === 'number' ? att.actualWorkingMinutes : null,
    actualWorkingHoursLabel: att.actualWorkingHoursLabel || null,
    isOngoing: Boolean(att.isOngoing),
    isShortHours: Boolean(att.isShortHours),
    lateStatus: att.lateStatus || null,
    isLateArrival: Boolean(att.isLateArrival),
    lateDurationMinutes: typeof att.lateDurationMinutes === 'number' ? att.lateDurationMinutes : 0,
    isHoliday: Boolean(att.isHoliday),
    holidayName: att.holidayName || null,
    isHolidayWork: Boolean(att.isHolidayWork),
  });

  const normalizeLeave = (lv) => ({
    id: lv.leaveCode || lv.id,
    realId: lv.id,
    leaveCode: lv.leaveCode || lv.id,
    employeeId: lv.employee?.employeeCode || lv.employeeId,
    employeeRealId: lv.employee?.id || lv.employeeId,
    employeeName: lv.employee?.name || 'Team Member',
    leaveType: lv.leaveType,
    startDate: lv.startDate ? (typeof lv.startDate === 'string' ? lv.startDate.split('T')[0] : new Date(lv.startDate).toISOString().split('T')[0]) : '',
    endDate: lv.endDate ? (typeof lv.endDate === 'string' ? lv.endDate.split('T')[0] : new Date(lv.endDate).toISOString().split('T')[0]) : '',
    totalDays: lv.totalDays || 1,
    reason: lv.reason,
    status:
      lv.status === 'APPROVED' || lv.status === 'Approved'
        ? 'Approved'
        : lv.status === 'REJECTED' || lv.status === 'Rejected'
        ? 'Rejected'
        : lv.status === 'CANCELLED' || lv.status === 'Cancelled'
        ? 'Cancelled'
        : 'Pending',
    appliedDate: lv.appliedAt ? (typeof lv.appliedAt === 'string' ? lv.appliedAt.split('T')[0] : new Date(lv.appliedAt).toISOString().split('T')[0]) : '',
    adminRemarks: lv.reviewerRemarks || '',
  });

  const normalizeTask = (tsk) => ({
    id: tsk.id,
    taskCode: tsk.taskCode,
    title: tsk.title,
    description: tsk.description || '',
    assignedTo: tsk.assignedTo?.name || 'Unassigned',
    assignedToId: tsk.assignedTo?.employeeCode || tsk.assignedToId,
    assignedToEmployeeId: tsk.assignedTo?.id || tsk.assignedToId,
    assignedBy: tsk.assignedBy?.name || 'Admin',
    assignedById: tsk.assignedBy?.employeeCode || tsk.assignedById,
    assignedByEmployeeId: tsk.assignedBy?.id || tsk.assignedById,
    priority:
      tsk.priority === 'URGENT'
        ? 'Urgent'
        : tsk.priority === 'HIGH'
        ? 'High'
        : tsk.priority === 'LOW'
        ? 'Low'
        : 'Medium',
    status:
      tsk.status === 'IN_PROGRESS'
        ? 'In Progress'
        : tsk.status === 'COMPLETED'
        ? 'Completed'
        : tsk.status === 'OVERDUE'
        ? 'Overdue'
        : tsk.status === 'CANCELLED'
        ? 'Cancelled'
        : 'To Do',
    startDate: tsk.startDate ? tsk.startDate.split('T')[0] : '',
    deadline: tsk.deadline ? tsk.deadline.split('T')[0] : '',
    reminder: tsk.reminderTime || '1 day before deadline',
    createdAt: tsk.createdAt || new Date().toISOString(),
    isRecurring: Boolean(tsk.recurringTaskId || tsk.recurringTask),
    recurringTaskId: tsk.recurringTaskId || tsk.recurringTask?.id || null,
    recurringCode: tsk.recurringTask?.recurringCode || null,
    recurringFrequency: tsk.recurringTask?.frequency || null,
    comments: (tsk.comments || []).map((c) => ({
      id: c.id,
      author: c.author,
      text: c.content,
      time: c.createdAt ? new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently',
    })),
  });

  const normalizeRecurringTask = (rec) => ({
    id: rec.id,
    recurringCode: rec.recurringCode,
    title: rec.title,
    description: rec.description || '',
    priority:
      rec.priority === 'URGENT'
        ? 'Urgent'
        : rec.priority === 'HIGH'
        ? 'High'
        : rec.priority === 'LOW'
        ? 'Low'
        : 'Medium',
    frequency:
      rec.frequency === 'DAILY'
        ? 'Daily'
        : rec.frequency === 'WEEKLY'
        ? 'Weekly'
        : rec.frequency === 'MONTHLY'
        ? 'Monthly'
        : rec.frequency,
    daysOfWeek: rec.daysOfWeek || [],
    dayOfMonth: rec.dayOfMonth || null,
    startDate: rec.startDate ? rec.startDate.split('T')[0] : '',
    endDate: rec.endDate ? rec.endDate.split('T')[0] : '',
    dueTime: rec.dueTime || '18:00',
    workingDaysOnly: rec.workingDaysOnly !== false,
    active: rec.active !== false,
    assignedTo: rec.assignedTo?.name || 'Unassigned',
    assignedToId: rec.assignedTo?.employeeCode || rec.assignedToId,
    assignedToRealId: rec.assignedTo?.id || rec.assignedToId,
    assignedBy: rec.assignedBy?.name || 'Admin',
    assignedById: rec.assignedBy?.employeeCode || rec.assignedById,
    totalOccurrences: rec._count?.occurrences || 0,
    totalTasks: rec._count?.tasks || 0,
  });

  const normalizeLead = (ld) => ({
    id: ld.id,
    leadCode: ld.leadCode,
    leadName: ld.leadName,
    companyName: ld.companyName || '',
    mobileNumber: ld.mobileNumber,
    email: ld.email || '',
    location: ld.location || '',
    requirement: ld.requirement || '',
    productInterested: ld.productInterested,
    source: ld.source || 'Website',
    leadAddedBy: ld.leadAddedBy || 'Website Form (Auto)',
    assignedTo: ld.assignedTo?.name || 'Unassigned',
    assignedToId: ld.assignedTo?.employeeCode || ld.assignedToId,
    status:
      ld.status === 'QUOTATION_SENT'
        ? 'Quotation Sent'
        : ld.status === 'CONTACTED'
        ? 'Contacted'
        : ld.status === 'FOLLOW_UP'
        ? 'Follow-up'
        : ld.status === 'QUALIFIED'
        ? 'Qualified'
        : ld.status === 'NEGOTIATION'
        ? 'Negotiation'
        : ld.status === 'WON'
        ? 'Won'
        : ld.status === 'LOST'
        ? 'Lost'
        : 'New',
    priority:
      ld.priority === 'URGENT'
        ? 'Urgent'
        : ld.priority === 'HIGH'
        ? 'High'
        : ld.priority === 'LOW'
        ? 'Low'
        : 'Medium',
    notes: ld.notes || '',
    followUpDate: ld.followUpDate ? ld.followUpDate.split('T')[0] : '',
    createdDate: ld.createdAt ? ld.createdAt.split('T')[0] : '',
    createdAt: ld.createdAt || (ld.createdDate ? new Date(ld.createdDate).toISOString() : new Date().toISOString()),
  });

  const normalizeProduct = (prod) => ({
    id: prod.id,
    productCode: prod.productCode,
    name: prod.name,
    brand: prod.brand,
    category: prod.category,
    productType: prod.productType || '',
    subcategory: prod.subcategory || '',
    status: prod.status || 'Active',
    documents: (prod.documents || []).map((d) => ({
      id: d.id,
      title: d.title,
      docType: d.documentType === 'datasheet' ? 'Datasheet' : d.documentType,
      fileName: d.fileName,
      fileSize: d.fileSize || '1.0 MB',
      version: d.version || 'v1.0',
      uploadedBy: d.uploadedBy || 'Admin',
      uploadedDate: d.createdAt ? d.createdAt.split('T')[0] : '',
      fileUrl: d.fileUrl || '/datasheets/sample.pdf',
    })),
  });

  const normalizeNotification = (notif) => ({
    id: notif.id,
    title: notif.title,
    message: notif.message,
    time: notif.createdAt
      ? new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Just now',
    unread: !notif.isRead,
    type: notif.type || 'system',
    relatedType: notif.relatedType,
    relatedId: notif.relatedId,
  });

  const normalizeMessage = (msg) => ({
    id: msg.id,
    senderId: msg.senderId,
    senderName: msg.sender?.employee?.name || msg.sender?.email?.split('@')[0] || 'User',
    recipientId: msg.recipientId || '',
    recipientName: 'Team Member',
    text: msg.content,
    time: msg.createdAt
      ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Just now',
    timestamp: msg.createdAt,
    isRead: !!msg.isRead,
  });

  const isTransientApiFailure = (res) =>
    !res?.success &&
    (res?.status === 0 || res?.status === 429 || (typeof res?.status === 'number' && res.status >= 500));

  // Independent Employee Fetcher (isolated from Leads and other modules; retries once on transient errors)
  const fetchEmployees = useCallback(async () => {
    setEmployeesLoading(true);
    setEmployeesError(null);
    try {
      let res = await apiRequest('/employees', 'GET', null, {}, { cache: 'no-store' });
      if (isTransientApiFailure(res)) {
        await new Promise((r) => setTimeout(r, 800));
        res = await apiRequest('/employees', 'GET', null, {}, { cache: 'no-store' });
      }
      if (res?.success && Array.isArray(res.data)) {
        setEmployees(res.data.map(normalizeEmployee));
        setEmployeesError(null);
        return { success: true, data: res.data };
      }
      // Preserve existing valid employees state if a refresh fails transiently
      const msg = res?.error?.message || res?.message || 'Unable to load team members.';
      if (res?.status !== 403) {
        setEmployeesError(msg);
      }
      return { success: false, status: res?.status, message: msg };
    } catch (err) {
      const msg = err?.message || 'Unable to load team members.';
      setEmployeesError(msg);
      return { success: false, message: msg };
    } finally {
      setEmployeesLoading(false);
    }
  }, []);

  // Independent Leads Fetcher (isolated from Employees and other modules; retries once on transient errors)
  const fetchLeads = useCallback(async () => {
    setLeadsLoading(true);
    setLeadsError(null);
    try {
      let res = await apiRequest('/leads', 'GET', null, {}, { cache: 'no-store' });
      if (isTransientApiFailure(res)) {
        await new Promise((r) => setTimeout(r, 800));
        res = await apiRequest('/leads', 'GET', null, {}, { cache: 'no-store' });
      }
      if (res?.success && Array.isArray(res.data)) {
        setLeads(res.data.map(normalizeLead));
        setLeadsError(null);
        return { success: true, data: res.data };
      }
      const msg = res?.error?.message || res?.message || 'Unable to load leads.';
      if (res?.status !== 403) {
        setLeadsError(msg);
      }
      return { success: false, status: res?.status, message: msg };
    } catch (err) {
      const msg = err?.message || 'Unable to load leads.';
      setLeadsError(msg);
      return { success: false, message: msg };
    } finally {
      setLeadsLoading(false);
    }
  }, []);

  // Fetch all domain data from Backend Database (each module isolated so one failure never hides another)
  const fetchAllData = useCallback(async () => {
    try {
      // Load employees and leads independently so neither can affect the other
      const [
        ,
        ,
        attRes,
        leaveRes,
        taskRes,
        prodRes,
        notifRes,
        settRes,
        auditRes,
        convoRes,
        recTaskRes,
        deptRes,
        roleRes,
      ] = await Promise.all([
        fetchEmployees(),
        fetchLeads(),
        apiRequest('/attendance', 'GET', null, {}, { cache: 'no-store' }),
        apiRequest('/leaves'),
        apiRequest('/tasks'),
        apiRequest('/products'),
        apiRequest('/notifications'),
        apiRequest('/settings', 'GET', null, {}, { cache: 'no-store' }),
        apiRequest('/audit'),
        apiRequest('/messages/conversations'),
        apiRequest('/tasks/recurring'),
        apiRequest('/departments'),
        apiRequest('/roles'),
      ]);

      if (deptRes?.success && deptRes.data) {
        setDepartments(deptRes.data);
      }
      if (roleRes?.success && roleRes.data) {
        setRoles(roleRes.data);
      }
      if (attRes?.success && attRes.data) {
        const normalizedAtt = attRes.data.map(normalizeAttendance);
        setAttendance(normalizedAtt);

        // Check if current user is checked in today (Asia/Kolkata)
        const todayStr = getOfficeTodayDateStr();
        const userAttToday = normalizedAtt.find(
          (a) => a.date === todayStr && a.checkIn && a.checkOut === '-'
        );
        setCheckedIn(!!userAttToday);
      }
      if (leaveRes?.success && leaveRes.data) {
        setLeaves(leaveRes.data.map(normalizeLeave));
      }
      if (taskRes?.success && taskRes.data) {
        setTasks(taskRes.data.map(normalizeTask));
      }
      if (recTaskRes?.success && recTaskRes.data) {
        setRecurringTasks(recTaskRes.data.map(normalizeRecurringTask));
      }
      if (prodRes?.success && prodRes.data) {
        setProducts(prodRes.data.map(normalizeProduct));
      }
      if (notifRes?.success && notifRes.data) {
        setNotifications(notifRes.data.map(normalizeNotification));
      }
      if (settRes?.success && settRes.data) {
        setSystemSettings((prev) => ({ ...prev, ...settRes.data }));
        if (settRes.data.holidayCalendar) {
          setHolidays(parseHolidayCalendar(settRes.data.holidayCalendar));
        }
      }
      if (auditRes?.success && auditRes.data) {
        setAuditLogs(
          auditRes.data.map((log) => ({
            id: log.id,
            action: log.action,
            performedBy: log.user?.employee?.name || log.user?.email || 'System',
            target: `${log.entityType}: ${log.entityId || ''}`,
            time: log.createdAt ? new Date(log.createdAt).toLocaleString() : '',
          }))
        );
      }
      if (convoRes?.success && Array.isArray(convoRes.data)) {
        const convos = convoRes.data;
        const dbGroups = convos
          .filter((c) => c.isGroup)
          .map((c) => ({
            id: c.id,
            name: c.title || 'Team Group',
            description: c.title || 'Team Group',
            memberIds: (c.members || []).map(
              (m) => m.user?.employee?.employeeCode || m.user?.employee?.id || m.userId
            ),
            createdBy: c.members?.[0]?.user?.employee?.name || 'Admin',
            createdAt: c.createdAt ? c.createdAt.split('T')[0] : '',
            avatar:
              (c.title || 'GP')
                .split(' ')
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase() || 'GP',
          }));
        setGroups(dbGroups);

        const dbMessages = [];
        convos.forEach((c) => {
          if (c.messages && c.messages.length > 0) {
            c.messages.forEach((m) => {
              const otherMember = c.members?.find((mb) => mb.userId !== m.senderId);
              dbMessages.push({
                id: m.id,
                conversationId: c.id,
                groupId: c.isGroup ? c.id : null,
                groupName: c.isGroup ? c.title : null,
                senderId:
                  m.sender?.employee?.employeeCode ||
                  m.sender?.employee?.id ||
                  m.senderId,
                senderName:
                  m.sender?.employee?.name || m.sender?.email?.split('@')[0] || 'User',
                senderAvatar:
                  m.sender?.employee?.avatar ||
                  m.sender?.employee?.name?.slice(0, 2).toUpperCase() ||
                  'TM',
                recipientId: !c.isGroup
                  ? otherMember?.user?.employee?.employeeCode ||
                    otherMember?.user?.employee?.id ||
                    otherMember?.userId ||
                    ''
                  : '',
                recipientName: otherMember?.user?.employee?.name || 'Team Member',
                text: m.content,
                time: m.createdAt
                  ? new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Just now',
                timestamp: m.createdAt,
                isRead: !!m.isRead,
              });
            });
          }
        });
        if (dbMessages.length > 0) {
          setMessages(dbMessages);
        }
      }
    } catch (err) {
      console.error('[CrmContext Fetch Error]:', err);
    }
  }, [fetchEmployees, fetchLeads]);

  // Load content translation bundle whenever locale changes
  useEffect(() => {
    loadContentBundle(locale);
  }, [locale, loadContentBundle]);

  // Load available enabled languages on startup
  useEffect(() => {
    async function loadLanguages() {
      const res = await apiRequest('/content/languages');
      if (res?.success && res.data?.length > 0) {
        setAvailableLanguages(res.data);
      }
    }
    loadLanguages();
  }, []);

  // Check authenticated session on startup (never emits USER_LOGIN; never wipes token on 5xx/network errors)
  const verifySession = useCallback(async () => {
    setIsLoadingAuth(true);
    setSessionCheckError(null);

    const storedToken = typeof window !== 'undefined' ? localStorage.getItem('crm_token') : null;
    if (storedToken) {
      setAuthToken(storedToken);
    }

    const applyAuthenticatedUser = (user) => {
      setCurrentUser({
        id: user.employee?.employeeCode || user.employee?.id || user.id,
        realId: user.employee?.id || user.id,
        userId: user.userId || user.email?.split('@')[0],
        name: user.employee?.name || user.email,
        email: user.email,
        role: user.role,
        department: user.employee?.department || 'Operations',
        designation: user.employee?.designation || 'Staff',
        status: user.isActive ? 'Active' : 'Inactive',
        avatar: user.employee?.avatar || 'SE',
        permissions: user.permissions || DEFAULT_PERMISSIONS,
      });
      setCurrentRole(user.role);
      setIsAuthenticated(true);
      setSessionCheckError(null);
    };

    const clearInvalidSession = () => {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('crm_token');
      }
      setAuthToken(null);
      setIsAuthenticated(false);
      setCurrentRole('');
      setSessionCheckError(null);
    };

    // Always verify via /auth/me (supports both Bearer token and HttpOnly cookie-only sessions)
    let meRes = await apiRequest('/auth/me');

    // Retry once on transient network/timeout/5xx errors before surfacing a recoverable error
    const isTransient = (res) =>
      !res?.success &&
      (res?.status === 0 || res?.status === 429 || (typeof res?.status === 'number' && res.status >= 500));

    if (isTransient(meRes)) {
      await new Promise((r) => setTimeout(r, 1500));
      meRes = await apiRequest('/auth/me');
    }

    if (meRes?.success && meRes.data) {
      applyAuthenticatedUser(meRes.data);
    } else if (meRes?.status === 401 || meRes?.status === 403) {
      // Genuine auth failure: invalid, expired, logged-out, or deactivated account
      clearInvalidSession();
    } else if (storedToken) {
      // Temporary server/DB/network outage — KEEP storedToken intact so user isn't logged out
      setSessionCheckError(
        meRes?.message || 'Unable to reach the server to verify your session. Your login is preserved.'
      );
      setIsAuthenticated(false);
    } else {
      // No stored token and cookie check couldn't complete
      setIsAuthenticated(false);
      setSessionCheckError(null);
    }

    setIsLoadingAuth(false);
  }, []);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  // When authenticated, load all database collections
  useEffect(() => {
    if (isAuthenticated) {
      fetchAllData();
    }
  }, [isAuthenticated, fetchAllData]);

  // Login Handler (Real Database Authentication — IP/Device/Browser captured server-side; no GPS)
  const login = async (credential, password, mode) => {
    const trimmed = (credential || '').trim();

    const payload = mode === 'EMPLOYEE'
      ? { userId: trimmed, password }
      : mode === 'ADMIN'
      ? { email: trimmed, password }
      : { email: trimmed, userId: trimmed, password };

    const res = await apiRequest('/auth/login', 'POST', payload, {}, { skipAuth: true });
    if (res?.success && res.data) {
      const { token, user } = res.data;
      if (typeof window !== 'undefined' && token) {
        localStorage.setItem('crm_token', token);
      }
      setAuthToken(token || null);
      setCurrentUser({
        id: user.employee?.employeeCode || user.employee?.id || user.id,
        realId: user.employee?.id || user.id,
        userId: user.userId || user.email?.split('@')[0],
        name: user.employee?.name || user.email,
        email: user.email,
        role: user.role,
        department: user.employee?.department || 'Operations',
        designation: user.employee?.designation || 'Staff',
        status: 'Active',
        avatar: user.employee?.avatar || 'SE',
        permissions: user.permissions || DEFAULT_PERMISSIONS,
      });
      setCurrentRole(user.role);
      setSessionCheckError(null);
      setIsAuthenticated(true);
      return { success: true };
    }

    return {
      success: false,
      message: res?.error?.message || res?.message || 'Login failed. Please check credentials.',
    };
  };

  // Logout Handler (Records Logout Timestamp/IP/Device, Invalidates Server Session, Clears Client State; no GPS)
  const logout = async () => {
    setIsLoggingOut(true);
    try {
      await apiRequest('/auth/logout', 'POST', {}, {}, { timeoutMs: 12000 });
    } catch (err) {
      console.warn('[Logout API warning]:', err);
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('crm_token');
      }
      setAuthToken(null);
      setIsAuthenticated(false);
      setSessionCheckError(null);
      setCurrentRole('');
      setCurrentUser({
        id: '',
        realId: '',
        userId: '',
        name: '',
        email: '',
        role: '',
        department: '',
        designation: '',
        status: 'Active',
        avatar: 'SE',
        permissions: DEFAULT_PERMISSIONS,
      });
      setEmployees([]);
      setEmployeesError(null);
      setEmployeesLoading(false);
      setAttendance([]);
      setLeaves([]);
      setTasks([]);
      setRecurringTasks([]);
      setLeads([]);
      setLeadsError(null);
      setLeadsLoading(false);
      setProducts([]);
      setNotifications([]);
      setMessages([]);
      setGroups([]);
      setAuditLogs([]);
      setCheckedIn(false);
      setIsLoggingOut(false);
      router.push('/');
    }
  };

  // Switch User (Prototype / Testing Persona Selector)
  const switchUser = async (targetUserId) => {
    const emp = employees.find((e) => e.userId === targetUserId || e.id === targetUserId);
    if (!emp) return;

    setCurrentUser(emp);
    setCurrentRole(emp.role);
  };

  // ----------------------------------------------------
  // EMPLOYEE MANAGEMENT (Persistent Database Sync)
  // ----------------------------------------------------
  const addEmployee = async (empData, frontImageFile = null, backImageFile = null) => {
    const res = await apiRequest('/employees', 'POST', {
      name: empData.name,
      email: empData.email,
      mobile: empData.mobile,
      department: empData.department,
      designation: empData.designation,
      departmentId: empData.departmentId,
      roleId: empData.roleId,
      reportingManager: empData.reportingManager,
      joiningDate: empData.joiningDate,
      role: empData.role || 'OPERATION_HEAD',
      userId: empData.userId,
      permissions: empData.permissions,
      idCardType: empData.idCardType,
      idCardNumber: empData.idCardNumber,
      password: empData.password,
    });

    if (res?.success && res.data) {
      const createdEmployee = res.data;
      let documents = [];
      // Upload KYC files to R2 if provided
      if (frontImageFile || backImageFile) {
        const kycFormData = new FormData();
        kycFormData.append('documentType', empData.idCardType || 'Aadhaar Card');
        kycFormData.append('documentNumber', empData.idCardNumber || 'KYC-DOC');
        if (frontImageFile) kycFormData.append('frontImage', frontImageFile);
        if (backImageFile) kycFormData.append('backImage', backImageFile);

        const docRes = await apiRequest(`/employees/${createdEmployee.id}/documents`, 'POST', kycFormData);
        if (docRes?.success && docRes.data) {
          documents = [docRes.data];
          createdEmployee.documents = documents;
        }
      }

      const normalized = normalizeEmployee(createdEmployee);
      setEmployees((prev) => [normalized, ...prev]);
      return { success: true, data: normalized };
    }
    return {
      success: false,
      error: res?.error?.message || res?.message || 'Failed to create team member. Server error occurred.',
    };
  };


  const getEmployeeKycSignedUrls = async (empId, docId) => {
    const res = await apiRequest(`/employees/${empId}/documents/${docId}/signed-url`);
    if (res?.success && res.data) {
      return res.data;
    }
    return null;
  };

  const deleteEmployeeDocument = async (empId, docId) => {
    const emp = employees.find((e) => e.id === empId);
    const realId = emp?.realId || empId;

    const res = await apiRequest(`/employees/${realId}/documents/${docId}`, 'DELETE');
    if (res?.success) {
      setEmployees((prev) =>
        prev.map((e) => {
          if (e.id === empId || e.realId === realId) {
            const updatedDocs = (e.documents || []).filter((d) => d.id !== docId);
            return {
              ...e,
              documents: updatedDocs,
              idCardFrontUrl: '',
              idCardBackUrl: '',
            };
          }
          return e;
        })
      );
      return true;
    }
    return false;
  };

  const getEmployeePassword = async (empId) => {
    const emp = employees.find((e) => e.id === empId || e.realId === empId || e.userId === empId);
    const realId = emp?.realId || empId;

    try {
      const res = await apiRequest(`/employees/${realId}/password`);
      if (res?.success && res?.data) {
        return res.data;
      }
    } catch (err) {
      console.warn('[getEmployeePassword API error]:', err);
    }

    return {
      hasPasswordSet: Boolean(emp?.user?.id || emp?.userId),
      isSecured: true,
      password: null,
      maskedPassword: '••••••••',
    };
  };

  const updateEmployee = async (empId, updatedData, frontImageFile = null, backImageFile = null) => {
    const emp = employees.find((e) => e.id === empId);
    const realId = emp?.realId || empId;

    const res = await apiRequest(`/employees/${realId}`, 'PUT', updatedData);
    if (!res?.success) {
      return {
        success: false,
        error: res?.error?.message || res?.message || 'Failed to update team member. Server error occurred.',
      };
    }

    if (updatedData.permissions) {
      await apiRequest(`/employees/${realId}/permissions`, 'PATCH', {
        permissions: updatedData.permissions,
      });
    }

    let newDocs = emp?.documents || [];
    let updatedFrontUrl = emp?.idCardFrontUrl;
    let updatedBackUrl = emp?.idCardBackUrl;

    if (frontImageFile || backImageFile) {
      const kycFormData = new FormData();
      kycFormData.append('documentType', updatedData.idCardType || emp?.idCardType || 'Aadhaar Card');
      kycFormData.append('documentNumber', updatedData.idCardNumber || emp?.idCardNumber || 'KYC-DOC');
      if (frontImageFile) kycFormData.append('frontImage', frontImageFile);
      if (backImageFile) kycFormData.append('backImage', backImageFile);

      const docRes = await apiRequest(`/employees/${realId}/documents`, 'POST', kycFormData);
      if (docRes?.success && docRes.data) {
        newDocs = [docRes.data, ...newDocs.filter((d) => d.id !== docRes.data.id)];
        if (docRes.data.frontImagePath) updatedFrontUrl = docRes.data.frontImagePath;
        if (docRes.data.backImagePath) updatedBackUrl = docRes.data.backImagePath;
      }
    }

    setEmployees((prev) =>
      prev.map((e) =>
        e.id === empId
          ? {
              ...e,
              ...updatedData,
              documents: newDocs,
              idCardType: updatedData.idCardType || e.idCardType,
              idCardNumber: updatedData.idCardNumber || e.idCardNumber,
              idCardFrontUrl: updatedFrontUrl,
              idCardBackUrl: updatedBackUrl,
            }
          : e
      )
    );
    return { success: true };
  };


  const deactivateEmployee = async (empId) => {
    const emp = employees.find((e) => e.id === empId);
    const realId = emp?.realId || empId;

    const res = await apiRequest(`/employees/${realId}/status`, 'PATCH', { status: 'Inactive' });
    if (res?.success) {
      setEmployees((prev) =>
        prev.map((e) => (e.id === empId ? { ...e, status: 'Inactive' } : e))
      );
      return { success: true };
    }
    return { success: false, error: res?.error?.message || res?.message || 'Failed to deactivate employee.' };
  };

  const reactivateEmployee = async (empId) => {
    const emp = employees.find((e) => e.id === empId);
    const realId = emp?.realId || empId;

    const res = await apiRequest(`/employees/${realId}/status`, 'PATCH', { status: 'Active' });
    if (res?.success) {
      setEmployees((prev) =>
        prev.map((e) => (e.id === empId ? { ...e, status: 'Active' } : e))
      );
      return { success: true };
    }
    return { success: false, error: res?.error?.message || res?.message || 'Failed to reactivate employee.' };
  };

  const updateEmployeePermissions = async (empId, newPermissions) => {
    const emp = employees.find((e) => e.id === empId);
    const realId = emp?.realId || empId;

    await apiRequest(`/employees/${realId}/permissions`, 'PATCH', { permissions: newPermissions });
    setEmployees((prev) =>
      prev.map((e) => (e.id === empId ? { ...e, permissions: newPermissions } : e))
    );
    if (currentUser.id === empId) {
      setCurrentUser((prev) => ({ ...prev, permissions: newPermissions }));
    }
  };

  // ----------------------------------------------------
  // DAILY ATTENDANCE & SHIFTS (Persistent Database Sync)
  // ----------------------------------------------------
  const getMyTodayAttendance = useCallback(
    (attList = attendance, user = currentUser) => {
      if (!user || (!user.id && !user.realId && !user.employeeCode)) return null;
      const todayStr = getOfficeTodayDateStr();
      return (
        attList.find(
          (a) =>
            a.date === todayStr &&
            (a.employeeRealId === user.realId ||
              a.employeeRealId === user.id ||
              a.employeeId === user.employeeCode ||
              a.employeeId === user.id ||
              a.employeeId === user.realId)
        ) || null
      );
    },
    [attendance, currentUser]
  );

  const todayAttendance = getMyTodayAttendance(attendance, currentUser);
  const isTodayCheckedIn = Boolean(
    todayAttendance &&
      todayAttendance.checkIn &&
      todayAttendance.checkIn !== '-' &&
      (!todayAttendance.checkOut || todayAttendance.checkOut === '-')
  );
  const isTodayCompleted = Boolean(
    todayAttendance &&
      todayAttendance.checkIn &&
      todayAttendance.checkIn !== '-' &&
      todayAttendance.checkOut &&
      todayAttendance.checkOut !== '-'
  );

  const checkIn = async () => {
    if (isSubmittingAttendance) return { success: false, message: 'Attendance request already in progress.' };
    setIsSubmittingAttendance(true);
    try {
      // IP, device type, OS, and browser are captured server-side from trusted headers (no GPS).
      const res = await apiRequest('/attendance/check-in', 'POST', { source: 'CRM Web' });
      if (res?.success && res.data) {
        const normalized = normalizeAttendance(res.data);
        setAttendance((prev) => [normalized, ...prev.filter((a) => a.id !== normalized.id)]);
        setCheckedIn(true);
        return { success: true, data: normalized };
      }
      const msg = res?.error?.message || res?.message || 'Failed to record check-in.';
      alert(msg);
      return { success: false, message: msg };
    } catch (err) {
      console.error('Check-in error:', err);
      const msg = err?.message || 'Failed to record check-in.';
      alert(msg);
      return { success: false, message: msg };
    } finally {
      setIsSubmittingAttendance(false);
    }
  };

  const checkOut = async () => {
    if (isSubmittingAttendance) return { success: false, message: 'Attendance request already in progress.' };

    // Check for incomplete tasks due today
    const todayStr = getOfficeTodayDateStr();
    const myIncompleteTasksDueToday = tasks.filter((t) => {
      if (t.status === 'Completed' || t.status === 'COMPLETED' || t.status === 'Cancelled') return false;
      const isAssignedToMe =
        t.assignedTo === currentUser?.name ||
        t.assignedToId === currentUser?.id ||
        t.assignedToId === currentUser?.employeeCode ||
        t.assignedToId === currentUser?.realId;
      if (!isAssignedToMe) return false;
      if (!t.deadline) return false;
      return t.deadline <= todayStr;
    });

    if (myIncompleteTasksDueToday.length > 0) {
      setEndOfDayTasks(myIncompleteTasksDueToday);
      setIsEndOfDayModalOpen(true);
      return { success: false, requiresTaskCheck: true };
    }

    setIsSubmittingAttendance(true);
    try {
      // IP, device type, OS, and browser are captured server-side from trusted headers (no GPS).
      const res = await apiRequest('/attendance/check-out', 'POST', {});
      if (res?.requiresTaskCheck && res.data?.pendingTasks) {
        setEndOfDayTasks(res.data.pendingTasks.map(normalizeTask));
        setIsEndOfDayModalOpen(true);
        return { success: false, requiresTaskCheck: true };
      }

      if (res?.success && res.data) {
        setCheckedIn(false);
        const normalized = normalizeAttendance(res.data);
        setAttendance((prev) =>
          prev.map((a) => (a.id === normalized.id ? normalized : a))
        );
        return { success: true, data: normalized };
      }
      const msg = res?.error?.message || res?.message || 'Failed to record check-out.';
      alert(msg);
      return { success: false, message: msg };
    } catch (err) {
      console.error('Check-out error:', err);
      const msg = err?.message || 'Failed to record check-out.';
      alert(msg);
      return { success: false, message: msg };
    } finally {
      setIsSubmittingAttendance(false);
    }
  };

  const toggleCheckIn = async () => {
    const myAtt = getMyTodayAttendance();
    if (!myAtt || !myAtt.checkIn || myAtt.checkIn === '-') {
      await checkIn();
    } else if (!myAtt.checkOut || myAtt.checkOut === '-') {
      await checkOut();
    }
  };

  const submitEndOfDayCheckOut = async (taskUpdates) => {
    if (isSubmittingAttendance) return { success: false, message: 'Check-out already in progress.' };
    setIsSubmittingAttendance(true);
    try {
      // Submit task updates + check-out atomically in a single backend transaction (no GPS)
      const res = await apiRequest('/attendance/check-out', 'POST', { taskUpdates });
      if (res?.success && res.data) {
        setCheckedIn(false);
        const normalized = normalizeAttendance(res.data);
        setAttendance((prev) =>
          prev.map((a) => (a.id === normalized.id ? normalized : a))
        );
        setIsEndOfDayModalOpen(false);
        setEndOfDayTasks([]);
        // Refresh tasks/notifications/messages in background after atomic checkout succeeds
        fetchAllData();
        return { success: true, data: normalized };
      }
      const msg = res?.error?.message || res?.message || 'Failed to complete check-out.';
      alert(msg);
      return { success: false, message: msg };
    } catch (err) {
      console.error('Submit EndOfDay CheckOut error:', err);
      const msg = err?.message || 'Failed to complete check-out.';
      alert(msg);
      return { success: false, message: msg };
    } finally {
      setIsSubmittingAttendance(false);
    }
  };

  const closeEndOfDayModal = () => {
    setIsEndOfDayModalOpen(false);
    setEndOfDayTasks([]);
  };

  const correctAttendance = async (recordId, newStatus, reason) => {
    const statusMap = {
      Present: 'PRESENT',
      Late: 'LATE',
      'Half Day': 'HALF_DAY',
      Absent: 'ABSENT',
      'On Leave': 'ON_LEAVE',
      Holiday: 'HOLIDAY',
      'Weekly Off': 'WEEKLY_OFF',
    };

    const res = await apiRequest(`/attendance/${recordId}/correct`, 'PATCH', {
      attendanceStatus: statusMap[newStatus] || newStatus,
      correctionReason: reason,
    });

    if (res?.success && res.data) {
      const normalized = normalizeAttendance(res.data);
      setAttendance((prev) =>
        prev.map((a) => (a.id === recordId ? normalized : a))
      );
      return { success: true, data: normalized };
    }
    return {
      success: false,
      message: res?.error?.message || res?.message || 'Failed to save attendance correction.',
    };
  };

  // Admin-only: update per-employee attendance verification configuration
  const updateEmployeeVerification = async (empId, verificationConfig) => {
    const emp = employees.find((e) => e.id === empId || e.realId === empId);
    const realId = emp?.realId || empId;
    const res = await apiRequest(`/employees/${realId}/verification`, 'PATCH', verificationConfig);
    if (res?.success && res.data) {
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === empId || e.realId === empId ? { ...e, ...verificationConfig } : e
        )
      );
    }
    return res;
  };

  // ----------------------------------------------------
  // LEAVE MANAGEMENT (Persistent Database Sync)
  // ----------------------------------------------------
  const applyLeave = async (leaveData) => {
    const res = await apiRequest('/leaves', 'POST', {
      leaveType: leaveData.leaveType,
      startDate: leaveData.startDate,
      endDate: leaveData.endDate,
      totalDays: leaveData.totalDays || 1,
      reason: leaveData.reason,
    });

    if (res?.success && res.data) {
      const normalized = normalizeLeave(res.data);
      setLeaves((prev) => [normalized, ...prev.filter((l) => l.realId !== normalized.realId && l.id !== normalized.id)]);
      return { success: true, data: normalized };
    }
    return { success: false, message: res?.message || 'Failed to submit leave request' };
  };

  const approveLeave = async (leaveId, remarks = '') => {
    const leaveItem = leaves.find((l) => l.id === leaveId || l.realId === leaveId || l.leaveCode === leaveId);
    const targetId = leaveItem?.realId || leaveId;

    const res = await apiRequest(`/leaves/${targetId}/status`, 'PATCH', {
      status: 'APPROVED',
      reviewerRemarks: remarks,
    });

    if (res?.success && res.data) {
      const normalized = normalizeLeave(res.data);
      setLeaves((prev) =>
        prev.map((l) => (l.id === leaveId || l.realId === targetId || l.leaveCode === leaveId ? normalized : l))
      );
    } else {
      setLeaves((prev) =>
        prev.map((l) =>
          l.id === leaveId || l.realId === targetId || l.leaveCode === leaveId
            ? { ...l, status: 'Approved', adminRemarks: remarks }
            : l
        )
      );
    }
  };

  const rejectLeave = async (leaveId, remarks = '') => {
    const leaveItem = leaves.find((l) => l.id === leaveId || l.realId === leaveId || l.leaveCode === leaveId);
    const targetId = leaveItem?.realId || leaveId;

    const res = await apiRequest(`/leaves/${targetId}/status`, 'PATCH', {
      status: 'REJECTED',
      reviewerRemarks: remarks,
    });

    if (res?.success && res.data) {
      const normalized = normalizeLeave(res.data);
      setLeaves((prev) =>
        prev.map((l) => (l.id === leaveId || l.realId === targetId || l.leaveCode === leaveId ? normalized : l))
      );
    } else {
      setLeaves((prev) =>
        prev.map((l) =>
          l.id === leaveId || l.realId === targetId || l.leaveCode === leaveId
            ? { ...l, status: 'Rejected', adminRemarks: remarks }
            : l
        )
      );
    }
  };

  // ----------------------------------------------------
  // TASK MANAGEMENT (Persistent Database Sync)
  // ----------------------------------------------------
  const addTask = async (taskData) => {
    const res = await apiRequest('/tasks', 'POST', {
      title: taskData.title,
      description: taskData.description,
      priority: (taskData.priority || 'MEDIUM').toUpperCase(),
      assignedToId: taskData.assignedToRealId || taskData.assignedToId,
      startDate: taskData.startDate,
      deadline: taskData.deadline,
      reminderTime: taskData.reminder,
    });

    if (res?.success && res.data) {
      const normalized = normalizeTask(res.data);
      setTasks((prev) => [normalized, ...prev]);
      return normalized;
    }
    return null;
  };

  const updateTaskStatus = async (taskId, newStatus) => {
    const statusMap = {
      'To Do': 'TODO',
      'In Progress': 'IN_PROGRESS',
      Completed: 'COMPLETED',
      Overdue: 'OVERDUE',
      Cancelled: 'CANCELLED',
    };

    await apiRequest(`/tasks/${taskId}/status`, 'PATCH', {
      status: statusMap[newStatus] || newStatus,
    });

    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t))
    );
  };

  const addTaskComment = async (taskId, commentText) => {
    const res = await apiRequest(`/tasks/${taskId}/comments`, 'POST', {
      content: commentText,
      author: currentUser.name,
    });

    const newComment = {
      id: res?.data?.id || `c-${Date.now()}`,
      author: currentUser.name,
      text: commentText,
      time: 'Just now',
    };

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, comments: [...(t.comments || []), newComment] } : t
      )
    );
  };

  const updateTask = async (taskId, taskData) => {
    const res = await apiRequest(`/tasks/${taskId}/status`, 'PATCH', {
      status: taskData.status,
    });
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, ...taskData } : t))
    );
  };

  // ----------------------------------------------------
  // RECURRING TASKS / DAILY SOPS (Persistent Database Sync)
  // ----------------------------------------------------
  const fetchRecurringTasks = async () => {
    const res = await apiRequest('/tasks/recurring');
    if (res?.success && res.data) {
      setRecurringTasks(res.data.map(normalizeRecurringTask));
    }
  };

  const addRecurringTask = async (recData) => {
    const res = await apiRequest('/tasks/recurring', 'POST', {
      title: recData.title,
      description: recData.description,
      priority: (recData.priority || 'MEDIUM').toUpperCase(),
      frequency: (recData.frequency || 'DAILY').toUpperCase(),
      daysOfWeek: recData.daysOfWeek || [],
      dayOfMonth: recData.dayOfMonth ? parseInt(recData.dayOfMonth, 10) : null,
      startDate: recData.startDate,
      endDate: recData.endDate || null,
      dueTime: recData.dueTime || null,
      workingDaysOnly: recData.workingDaysOnly !== false,
      assignedToId: recData.assignedToRealId || recData.assignedToId,
      active: recData.active !== false,
    });

    if (res?.success && res.data) {
      const normalized = normalizeRecurringTask(res.data);
      setRecurringTasks((prev) => [normalized, ...prev]);

      // Refresh task list as today's occurrence may have been generated immediately
      const taskRes = await apiRequest('/tasks');
      if (taskRes?.success && taskRes.data) {
        setTasks(taskRes.data.map(normalizeTask));
      }

      return normalized;
    }
    return null;
  };

  const updateRecurringTask = async (recId, recData) => {
    const res = await apiRequest(`/tasks/recurring/${recId}`, 'PUT', {
      title: recData.title,
      description: recData.description,
      priority: (recData.priority || 'MEDIUM').toUpperCase(),
      frequency: (recData.frequency || 'DAILY').toUpperCase(),
      daysOfWeek: recData.daysOfWeek || [],
      dayOfMonth: recData.dayOfMonth ? parseInt(recData.dayOfMonth, 10) : null,
      startDate: recData.startDate,
      endDate: recData.endDate || null,
      dueTime: recData.dueTime || null,
      workingDaysOnly: recData.workingDaysOnly !== false,
      assignedToId: recData.assignedToRealId || recData.assignedToId,
      active: recData.active !== false,
    });

    if (res?.success && res.data) {
      const normalized = normalizeRecurringTask(res.data);
      setRecurringTasks((prev) =>
        prev.map((r) => (r.id === recId ? normalized : r))
      );

      // Refresh task list
      const taskRes = await apiRequest('/tasks');
      if (taskRes?.success && taskRes.data) {
        setTasks(taskRes.data.map(normalizeTask));
      }

      return normalized;
    }
    return null;
  };

  const toggleRecurringTaskStatus = async (recId, active) => {
    const res = await apiRequest(`/tasks/recurring/${recId}/status`, 'PATCH', {
      active,
    });

    if (res?.success) {
      setRecurringTasks((prev) =>
        prev.map((r) => (r.id === recId ? { ...r, active } : r))
      );

      if (active) {
        // Refresh task list if reactivated and generated today's task
        const taskRes = await apiRequest('/tasks');
        if (taskRes?.success && taskRes.data) {
          setTasks(taskRes.data.map(normalizeTask));
        }
      }
      return true;
    }
    return false;
  };

  const deleteRecurringTask = async (recId) => {
    const res = await apiRequest(`/tasks/recurring/${recId}`, 'DELETE');
    if (res?.success) {
      setRecurringTasks((prev) => prev.filter((r) => r.id !== recId));
      return true;
    }
    return false;
  };

  const generateRecurringTasks = async () => {
    const res = await apiRequest('/tasks/recurring/generate', 'POST');
    if (res?.success) {
      const taskRes = await apiRequest('/tasks');
      if (taskRes?.success && taskRes.data) {
        setTasks(taskRes.data.map(normalizeTask));
      }
      return res.data;
    }
    return null;
  };

  // ----------------------------------------------------
  // LEADS & PIPELINE (Persistent Database Sync)
  // ----------------------------------------------------
  const addLead = async (leadData) => {
    const res = await apiRequest('/leads', 'POST', {
      leadName: leadData.leadName || leadData.contactPerson,
      companyName: leadData.companyName,
      mobileNumber: leadData.mobileNumber || leadData.phone,
      email: leadData.email,
      location: leadData.location,
      requirement: leadData.requirement,
      productInterested: leadData.productInterested,
      source: leadData.source || 'website',
      priority: (leadData.priority || 'MEDIUM').toUpperCase(),
      assignedToId: leadData.assignedToId,
      followUpDate: leadData.followUpDate,
      notes: leadData.notes,
    });

    if (res?.success && res.data) {
      const normalized = normalizeLead(res.data);
      setLeads((prev) => [normalized, ...prev]);
      return normalized;
    }
    return null;
  };

  const updateLeadStatus = async (leadId, newStatus) => {
    const statusMap = {
      New: 'NEW',
      Contacted: 'CONTACTED',
      'Follow-up': 'FOLLOW_UP',
      Qualified: 'QUALIFIED',
      'Quotation Sent': 'QUOTATION_SENT',
      Negotiation: 'NEGOTIATION',
      Won: 'WON',
      Lost: 'LOST',
    };

    await apiRequest(`/leads/${leadId}/status`, 'PATCH', {
      status: statusMap[newStatus] || newStatus,
    });

    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
    );
  };

  const updateLead = async (leadId, updatedFields) => {
    await apiRequest(`/leads/${leadId}`, 'PATCH', updatedFields);
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, ...updatedFields } : l))
    );
  };

  const deleteLead = async (leadId) => {
    const res = await apiRequest(`/leads/${encodeURIComponent(leadId)}`, 'DELETE');
    if (res?.success) {
      // Remove locally and refresh ONLY leads — never modifies or resets employees/users
      setLeads((prev) => prev.filter((l) => l.id !== leadId));
      await fetchLeads();
      return {
        success: true,
        data: res.data,
        message: res.message || 'Lead deleted successfully.',
      };
    }
    return {
      success: false,
      message: res?.error?.message || res?.message || 'Failed to delete lead.',
    };
  };

  // ----------------------------------------------------
  // PRODUCT & DOCUMENT LIBRARY (Single Source of Truth)
  // ----------------------------------------------------
  const addProduct = async (prodData) => {
    const res = await apiRequest('/products', 'POST', prodData);
    if (res?.success && res.data) {
      const normalized = normalizeProduct(res.data);
      setProducts((prev) => [normalized, ...prev]);
      return normalized;
    }
    return null;
  };

  const uploadProductDocument = async (productId, docData, file = null) => {
    let payload;
    if (file) {
      payload = new FormData();
      payload.append('file', file);
      payload.append('title', docData.title);
      payload.append('documentType', docData.docType || 'datasheet');
      payload.append('version', docData.version || 'v1.0');
    } else {
      payload = {
        title: docData.title,
        documentType: docData.docType || 'datasheet',
        fileName: docData.fileName,
        fileSize: docData.fileSize || '1.2 MB',
        version: docData.version || 'v1.0',
        fileUrl: docData.fileUrl || '/datasheets/sample.pdf',
        uploadedBy: currentUser?.name || 'Admin',
      };
    }

    const res = await apiRequest(`/products/${productId}/documents`, 'POST', payload);

    if (res?.success && res.data) {
      const newDoc = {
        id: res.data.id,
        title: res.data.title,
        docType: res.data.documentType || res.data.docType,
        fileName: res.data.fileName,
        fileSize: res.data.fileSize,
        version: res.data.version,
        uploadedBy: res.data.uploadedBy,
        uploadedDate: res.data.createdAt ? res.data.createdAt.split('T')[0] : new Date().toISOString().split('T')[0],
        fileUrl: res.data.fileUrl,
        storagePath: res.data.storagePath,
      };

      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId ? { ...p, documents: [...(p.documents || []), newDoc] } : p
        )
      );
      return newDoc;
    } else {
      const fallbackDoc = {
        id: `doc-${Date.now()}`,
        title: docData.title,
        docType: docData.docType || 'Datasheet',
        fileName: docData.fileName || file?.name || 'document.pdf',
        fileSize: docData.fileSize || '1.2 MB',
        version: docData.version || 'v1.0',
        uploadedBy: currentUser?.name || 'Admin',
        uploadedDate: new Date().toISOString().split('T')[0],
        fileUrl: docData.fileUrl || '/datasheets/sample.pdf',
      };
      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId ? { ...p, documents: [...(p.documents || []), fallbackDoc] } : p
        )
      );
      return fallbackDoc;
    }
  };

  const replaceProductDocument = async (productId, docId, newDocData, file = null) => {
    let payload;
    if (file) {
      payload = new FormData();
      payload.append('file', file);
      payload.append('title', newDocData.title);
      payload.append('version', newDocData.version);
    } else {
      payload = {
        title: newDocData.title,
        fileName: newDocData.fileName,
        version: newDocData.version,
        fileSize: newDocData.fileSize,
        fileUrl: newDocData.fileUrl,
        uploadedBy: currentUser?.name || 'Admin',
      };
    }

    const res = await apiRequest(`/products/${productId}/documents/${docId}`, 'PUT', payload);

    if (res?.success && res.data) {
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== productId) return p;
          return {
            ...p,
            documents: (p.documents || []).map((doc) =>
              doc.id === docId
                ? {
                    ...doc,
                    title: res.data.title,
                    fileName: res.data.fileName,
                    version: res.data.version,
                    fileSize: res.data.fileSize,
                    fileUrl: res.data.fileUrl,
                    storagePath: res.data.storagePath,
                    uploadedBy: res.data.uploadedBy,
                    uploadedDate: new Date().toISOString().split('T')[0],
                  }
                : doc
            ),
          };
        })
      );
      return res.data;
    }
    return null;
  };

  const getProductDocumentSignedUrl = async (productId, docId) => {
    const res = await apiRequest(`/products/${productId}/documents/${docId}/signed-url`);
    if (res?.success && (res.data?.signedUrl || res.data?.url)) {
      return res.data.signedUrl || res.data.url;
    }
    return null;
  };

  const deleteProductDocument = async (productId, docId) => {
    await apiRequest(`/products/${productId}/documents/${docId}`, 'DELETE');
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? { ...p, documents: (p.documents || []).filter((d) => d.id !== docId) }
          : p
      )
    );
  };

  // ----------------------------------------------------
  // INTERNAL MESSAGING (Database Persistence + Direct & Groups)
  // ----------------------------------------------------
  const fetchConversationMessages = async (targetId, isGroup = false) => {
    try {
      const endpoint = isGroup
        ? `/messages/conversations/${targetId}`
        : `/messages/${targetId}`;
      const res = await apiRequest(endpoint);
      if (res?.success && Array.isArray(res.data)) {
        const normalized = res.data.map((m) => ({
          id: m.id,
          conversationId: m.conversationId,
          groupId: isGroup ? targetId : null,
          groupName: isGroup ? groups.find((g) => g.id === targetId)?.name : null,
          senderId:
            m.sender?.employee?.employeeCode ||
            m.sender?.employee?.id ||
            m.senderId,
          senderName:
            m.sender?.employee?.name || m.sender?.email?.split('@')[0] || 'User',
          senderAvatar:
            m.sender?.employee?.avatar ||
            m.sender?.employee?.name?.slice(0, 2).toUpperCase() ||
            'TM',
          recipientId: !isGroup ? targetId : '',
          recipientName: 'Team Member',
          text: m.content,
          time: m.createdAt
            ? new Date(m.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Just now',
          timestamp: m.createdAt,
          isRead: !!m.isRead,
        }));
        setMessages((prev) => {
          const otherMsgs = prev.filter((existing) => {
            if (isGroup) return existing.groupId !== targetId;
            return !(
              (existing.senderId === currentUser?.id && existing.recipientId === targetId) ||
              (existing.senderId === targetId && existing.recipientId === currentUser?.id)
            );
          });
          return [...otherMsgs, ...normalized];
        });
      }
    } catch (err) {
      console.error('[CrmContext fetchConversationMessages Error]:', err);
    }
  };

  const sendMessage = async (recipientOrGroupId, text, isGroup = false, attachmentFile = null) => {
    try {
      let payload;
      if (attachmentFile) {
        payload = new FormData();
        payload.append('attachment', attachmentFile);
        payload.append('content', text || attachmentFile.name);
        if (isGroup) {
          payload.append('conversationId', recipientOrGroupId);
        } else {
          payload.append('recipientId', recipientOrGroupId);
        }
      } else {
        payload = isGroup
          ? { conversationId: recipientOrGroupId, message: text }
          : { recipientId: recipientOrGroupId, message: text };
      }

      const res = await apiRequest('/messages', 'POST', payload);
      const created = res?.data;

      const group = isGroup ? groups.find((g) => g.id === recipientOrGroupId) : null;
      const recipient = !isGroup ? employees.find((e) => e.id === recipientOrGroupId) : null;

      const newMsg = {
        id: created?.id || `MSG-${Date.now()}`,
        conversationId: created?.conversationId || (isGroup ? recipientOrGroupId : null),
        groupId: isGroup ? recipientOrGroupId : null,
        groupName: group?.name || (isGroup ? 'Team Group' : null),
        senderId: currentUser?.id,
        senderName: currentUser?.name || 'User',
        senderAvatar: currentUser?.avatar || currentUser?.name?.slice(0, 2).toUpperCase() || 'SE',
        recipientId: !isGroup ? recipientOrGroupId : '',
        recipientName: recipient?.name || 'Team Member',
        text: text || attachmentFile?.name || '',
        attachmentPath: created?.attachmentPath || null,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        timestamp: new Date().toISOString(),
        isRead: true,
      };

      setMessages((prev) => [...prev, newMsg]);
      return newMsg;
    } catch (err) {
      console.error('[CrmContext sendMessage Error]:', err);
    }
  };

  const getMessageAttachmentSignedUrl = async (messageId) => {
    const res = await apiRequest(`/messages/attachments/${messageId}/signed-url`);
    if (res?.success && res.data?.signedUrl) {
      return res.data.signedUrl;
    }
    return null;
  };

  const createGroup = async (name, memberIds, description = '') => {
    try {
      const res = await apiRequest('/messages/groups', 'POST', {
        name,
        memberIds,
        description,
      });

      if (res?.success && res.data) {
        const convo = res.data;
        const newGroup = {
          id: convo.id,
          name: convo.title || name,
          description: description || convo.title || 'Team Group',
          memberIds:
            convo.members?.map(
              (m) =>
                m.user?.employee?.employeeCode ||
                m.user?.employee?.id ||
                m.userId
            ) || Array.from(new Set([currentUser?.id, ...memberIds])),
          createdBy: currentUser?.name || 'Admin',
          createdAt: convo.createdAt
            ? convo.createdAt.split('T')[0]
            : new Date().toISOString().split('T')[0],
          avatar:
            (convo.title || name)
              .split(' ')
              .map((w) => w[0])
              .slice(0, 2)
              .join('')
              .toUpperCase() || 'GP',
        };
        setGroups((prev) => [newGroup, ...prev]);
        return newGroup;
      }
    } catch (err) {
      console.error('[CrmContext createGroup Error]:', err);
    }
    return null;
  };

  const markConversationRead = async (otherUserId) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.recipientId === currentUser.id && m.senderId === otherUserId ? { ...m, isRead: true } : m
      )
    );
  };

  const markGroupRead = (groupId) => {
    setMessages((prev) =>
      prev.map((m) => (m.groupId === groupId ? { ...m, isRead: true } : m))
    );
  };

  // ----------------------------------------------------
  // NOTIFICATIONS (Database Persistence)
  // ----------------------------------------------------
  const markNotificationRead = async (notifId) => {
    await apiRequest(`/notifications/${notifId}/read`, 'PATCH');
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, unread: false } : n))
    );
  };

  const markAllNotificationsRead = async () => {
    await apiRequest('/notifications/mark-all-read', 'PATCH');
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  // ----------------------------------------------------
  // SYSTEM SETTINGS (Database Persistence)
  // ----------------------------------------------------
  const refreshSettingsAndAttendance = useCallback(async () => {
    try {
      const [settRes, attRes] = await Promise.all([
        apiRequest('/settings', 'GET', null, {}, { cache: 'no-store' }),
        apiRequest('/attendance', 'GET', null, {}, { cache: 'no-store' }),
      ]);
      if (settRes?.success && settRes.data) {
        setSystemSettings((prev) => ({ ...prev, ...settRes.data }));
        if (settRes.data.holidayCalendar) {
          setHolidays(parseHolidayCalendar(settRes.data.holidayCalendar));
        }
      }
      if (attRes?.success && attRes.data) {
        const normalizedAtt = attRes.data.map(normalizeAttendance);
        setAttendance(normalizedAtt);
      }
    } catch (err) {
      console.error('[CrmContext refreshSettingsAndAttendance Error]:', err);
    }
  }, []);

  const updateSystemSettings = async (newSettings) => {
    const res = await apiRequest('/settings', 'PATCH', newSettings);
    if (res?.success) {
      if (res.data && typeof res.data === 'object') {
        setSystemSettings((prev) => ({ ...prev, ...res.data }));
      } else {
        setSystemSettings((prev) => ({ ...prev, ...newSettings }));
      }
      await refreshSettingsAndAttendance();
      return { success: true, data: res.data, message: res.message || 'Settings saved successfully' };
    }
    return {
      success: false,
      message: res?.error?.message || res?.message || 'Failed to save settings.',
    };
  };

  // ----------------------------------------------------
  // HOLIDAY CALENDAR (Admin CRUD, Read-Only for Employees)
  // ----------------------------------------------------
  const fetchHolidays = useCallback(async () => {
    const res = await apiRequest('/settings/holidays');
    if (res?.success && Array.isArray(res.data)) {
      const normalized = parseHolidayCalendar(res.data);
      setHolidays(normalized);
      return normalized;
    }
    return holidays;
  }, [holidays]);

  const addHoliday = async ({ date, name }) => {
    const res = await apiRequest('/settings/holidays', 'POST', { date, name });
    if (res?.success && Array.isArray(res.data?.holidays)) {
      setHolidays(parseHolidayCalendar(res.data.holidays));
      return { success: true, data: res.data.holiday };
    }
    return {
      success: false,
      message: res?.error?.message || res?.message || 'Failed to add holiday.',
    };
  };

  const updateHoliday = async (id, { date, name }) => {
    const res = await apiRequest(`/settings/holidays/${encodeURIComponent(id)}`, 'PUT', { date, name });
    if (res?.success && Array.isArray(res.data?.holidays)) {
      setHolidays(parseHolidayCalendar(res.data.holidays));
      return { success: true, data: res.data.holiday };
    }
    return {
      success: false,
      message: res?.error?.message || res?.message || 'Failed to update holiday.',
    };
  };

  const deleteHoliday = async (id) => {
    const res = await apiRequest(`/settings/holidays/${encodeURIComponent(id)}`, 'DELETE');
    if (res?.success && Array.isArray(res.data?.holidays)) {
      setHolidays(parseHolidayCalendar(res.data.holidays));
      return { success: true };
    }
    return {
      success: false,
      message: res?.error?.message || res?.message || 'Failed to delete holiday.',
    };
  };

  // ----------------------------------------------------
  // REPORTS & PAYROLL
  // ----------------------------------------------------
  const generateMonthlyPayrollData = (month, year, filterDept = 'ALL', filterEmpId = 'ALL') => {
    const monthNames = [
      'january', 'february', 'march', 'april', 'may', 'june',
      'july', 'august', 'september', 'october', 'november', 'december',
    ];
    const todayStr = getOfficeTodayDateStr(); // YYYY-MM-DD in IST
    const [curY, curM, curD] = todayStr.split('-').map(Number);

    const targetYear = parseInt(year, 10) || curY;
    let monthIdx = curM - 1;
    if (typeof month === 'string') {
      const idx = monthNames.indexOf(month.trim().toLowerCase());
      if (idx !== -1) monthIdx = idx;
      else if (!isNaN(parseInt(month, 10))) monthIdx = Math.max(0, Math.min(11, parseInt(month, 10) - 1));
    } else if (typeof month === 'number') {
      monthIdx = Math.max(0, Math.min(11, month - 1));
    }
    const monthNum = monthIdx + 1;
    const monthPrefix = `${targetYear}-${String(monthNum).padStart(2, '0')}`;
    const monthStats = getMonthHolidayStats(targetYear, monthIdx, holidays);
    const totalDaysInMonth = monthStats.totalDaysInMonth;

    const isFutureMonth = targetYear > curY || (targetYear === curY && monthNum > curM);
    const isCurrentMonth = targetYear === curY && monthNum === curM;
    const lastElapsedDay = isFutureMonth ? 0 : isCurrentMonth ? curD : totalDaysInMonth;
    let elapsedWorkingDays = 0;
    for (let d = 1; d <= lastElapsedDay; d++) {
      const key = new Date(Date.UTC(targetYear, monthIdx, d)).toISOString().split('T')[0];
      if (!monthStats.uniqueOffDays.has(key)) elapsedWorkingDays++;
    }

    const monthStart = new Date(Date.UTC(targetYear, monthIdx, 1));
    const monthEnd = new Date(Date.UTC(targetYear, monthIdx, totalDaysInMonth));

    const collectOverlapWorkingDateKeys = (startStr, endStr, holidayDateSet) => {
      if (!startStr || !endStr) return [];
      const s = new Date(`${startStr.split('T')[0]}T00:00:00Z`);
      const e = new Date(`${endStr.split('T')[0]}T00:00:00Z`);
      if (isNaN(s.getTime()) || isNaN(e.getTime())) return [];
      const lo = s.getTime() > monthStart.getTime() ? s : monthStart;
      const hi = e.getTime() < monthEnd.getTime() ? e : monthEnd;
      if (hi.getTime() < lo.getTime()) return [];
      const keys = [];
      const cur = new Date(lo);
      while (cur.getTime() <= hi.getTime()) {
        const key = cur.toISOString().split('T')[0];
        if (cur.getUTCDay() !== 0 && !holidayDateSet.has(key)) keys.push(key);
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      return keys;
    };

    let targetEmployees = employees.filter((e) => e.status === 'Active');
    if (filterDept !== 'ALL') {
      targetEmployees = targetEmployees.filter((e) => e.department === filterDept);
    }
    if (filterEmpId !== 'ALL') {
      targetEmployees = targetEmployees.filter((e) => e.id === filterEmpId || e.realId === filterEmpId);
    }

    return targetEmployees.map((emp) => {
      const empAtt = attendance.filter(
        (a) =>
          (a.employeeId === emp.id || a.employeeRealId === emp.realId) &&
          typeof a.date === 'string' &&
          a.date.startsWith(monthPrefix)
      );
      const presentDays = empAtt.filter((a) => a.status === 'Present').length;
      const lateDays = empAtt.filter((a) => a.status === 'Late').length;
      const halfDays = empAtt.filter((a) => a.status === 'Half Day').length;

      const holidayWorkedDays = empAtt.filter((a) => {
        const key = normalizeDateKey(a.date);
        const hasCheckIn = Boolean(a.checkIn && a.checkIn !== '-');
        return Boolean(key && monthStats.holidayDateSet.has(key) && hasCheckIn);
      }).length;

      const holidayDates = new Set(monthStats.holidayDateSet);
      for (const a of empAtt) {
        if (a.status === 'Holiday') {
          const key = normalizeDateKey(a.date);
          if (key) holidayDates.add(key);
        }
      }
      const holidayCount = holidayDates.size;

      const extraWeeklyOffDates = new Set();
      for (const a of empAtt) {
        if (a.status === 'Weekly Off') {
          const key = normalizeDateKey(a.date);
          if (key && !monthStats.sundayDates.has(key) && !holidayDates.has(key)) {
            extraWeeklyOffDates.add(key);
          }
        }
      }
      let sundayOverlapsCount = 0;
      for (const sDate of monthStats.sundayDates) {
        if (holidayDates.has(sDate)) sundayOverlapsCount++;
      }
      const weeklyOffs = (monthStats.totalSundays - sundayOverlapsCount) + extraWeeklyOffDates.size;

      const allOffDates = new Set([...monthStats.sundayDates, ...holidayDates, ...extraWeeklyOffDates]);

      // SAFEGUARD: Count ONLY explicit Absent records on working days (never mark holidays/Sundays absent)
      const absentDays = empAtt.filter((a) => {
        if (a.status !== 'Absent') return false;
        const key = normalizeDateKey(a.date);
        return Boolean(key && !allOffDates.has(key));
      }).length;

      const leaveAttDateKeys = new Set();
      for (const a of empAtt) {
        if (a.status === 'On Leave') {
          const key = normalizeDateKey(a.date);
          if (key && !allOffDates.has(key)) leaveAttDateKeys.add(key);
        }
      }

      const approvedLeaveDateKeys = new Set();
      leaves
        .filter((l) => (l.employeeId === emp.id || l.employeeRealId === emp.realId) && l.status === 'Approved')
        .forEach((l) => {
          collectOverlapWorkingDateKeys(l.startDate, l.endDate, holidayDates).forEach((k) =>
            approvedLeaveDateKeys.add(k)
          );
        });
      const leaveDays = Math.max(leaveAttDateKeys.size, approvedLeaveDateKeys.size);

      const missingCheckOutDays = empAtt.filter(
        (a) => a.checkIn && a.checkIn !== '-' && (a.checkOut === '-' || String(a.checkOut).startsWith('Auto-Closed'))
      ).length;

      const accountedWorkingDates = new Set(approvedLeaveDateKeys);
      for (const a of empAtt) {
        const key = normalizeDateKey(a.date);
        if (!key || allOffDates.has(key)) continue;
        if (['Present', 'Late', 'Half Day', 'Absent', 'On Leave'].includes(a.status)) {
          accountedWorkingDates.add(key);
        }
      }
      const unrecordedDays = Math.max(0, elapsedWorkingDays - accountedWorkingDates.size);

      const totalLateMinutes = empAtt.reduce((acc, a) => acc + (a.lateMinutes || 0), 0);
      const totalMinutes = empAtt.reduce((acc, a) => {
        if (typeof a.workingMinutes === 'number' && a.workingMinutes > 0) return acc + a.workingMinutes;
        const m = typeof a.workingHours === 'string' ? a.workingHours.match(/^([\d.]+)\s*hrs?$/i) : null;
        return m ? acc + Math.round(parseFloat(m[1]) * 60) : acc;
      }, 0);
      const totalHours = totalMinutes / 60;

      return {
        employeeId: emp.id,
        employeeCode: emp.id,
        employeeName: emp.name,
        department: emp.department,
        designation: emp.designation,
        workingDays: Math.max(0, totalDaysInMonth - allOffDates.size),
        presentDays,
        lateDays,
        halfDays,
        leaveDays,
        holidays: holidayCount,
        holidayWorkedDays,
        holidaySundayOverlapCount: sundayOverlapsCount,
        absentDays,
        unrecordedDays,
        missingCheckOutDays,
        totalLateMinutes,
        totalHours: `${totalHours.toFixed(1)} hrs`,
        weeklyOffs,
      };
    });
  };

  const escapeCsvCell = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const exportPayrollReportCSV = (month, year, filterDept = 'ALL', filterEmpId = 'ALL') => {
    const data = generateMonthlyPayrollData(month, year, filterDept, filterEmpId);
    const headers = [
      'Team Member ID',
      'Team Member Name',
      'Department',
      'Designation',
      'Working Days',
      'Present Days',
      'Late Days',
      'Half Days',
      'Leave Days',
      'Holidays',
      'Weekly Offs (Sundays)',
      'Absent (Explicit)',
      'Unrecorded Days',
      'Missing Check-Out',
      'Total Late (Mins)',
      'Total Working Hours',
    ];

    const rows = data.map((d) => [
      escapeCsvCell(d.employeeId),
      escapeCsvCell(d.employeeName),
      escapeCsvCell(d.department),
      escapeCsvCell(d.designation),
      d.workingDays,
      d.presentDays,
      d.lateDays,
      d.halfDays,
      d.leaveDays,
      d.holidays,
      d.weeklyOffs,
      d.absentDays,
      d.unrecordedDays,
      d.missingCheckOutDays,
      d.totalLateMinutes,
      escapeCsvCell(d.totalHours),
    ]);

    const csvString = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Swaati_Enterprises_Attendance_Report_${month}_${year}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportLeadsReportCSV = (leadsToExport) => {
    const data = leadsToExport || leads;
    const headers = [
      'Lead ID',
      'Created Date',
      'Created Time',
      'Client / Company',
      'Contact Person',
      'Mobile Number',
      'Email',
      'Location',
      'Product Interested',
      'Requirement',
      'Source',
      'Assigned To',
      'Status',
      'Priority',
      'Follow-up Date',
      'Notes',
    ];

    const rows = data.map((l) => {
      const d = l.createdAt ? new Date(l.createdAt) : null;
      const dateStr = d && !isNaN(d.getTime())
        ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        : (l.createdDate || '-');
      const timeStr = d && !isNaN(d.getTime())
        ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
        : '';

      return [
        `"${l.leadCode || l.id}"`,
        `"${dateStr}"`,
        `"${timeStr}"`,
        `"${(l.companyName || l.leadName || '').replace(/"/g, '""')}"`,
        `"${(l.leadName || '').replace(/"/g, '""')}"`,
        `"${l.mobileNumber || ''}"`,
        `"${l.email || ''}"`,
        `"${(l.location || '').replace(/"/g, '""')}"`,
        `"${(l.productInterested || '').replace(/"/g, '""')}"`,
        `"${(l.requirement || '').replace(/"/g, '""')}"`,
        `"${l.source || ''}"`,
        `"${(l.assignedTo || '').replace(/"/g, '""')}"`,
        `"${l.status || 'New'}"`,
        `"${l.priority || 'Medium'}"`,
        `"${l.followUpDate || ''}"`,
        `"${(l.notes || '').replace(/"/g, '""')}"`,
      ];
    });

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Swaati_Enterprises_Leads_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getLoginLogoutActivity = useCallback(async (employeeId = null) => {
    if (currentRole !== 'ADMIN') return [];
    const query = employeeId ? `?employeeId=${encodeURIComponent(employeeId)}` : '';
    const res = await apiRequest(`/audit/login-activity${query}`);
    if (res?.success && Array.isArray(res.data)) {
      return res.data;
    }
    return [];
  }, [currentRole]);

  const getEmployeeActivityLogs = async (empId) => {
    if (currentRole !== 'ADMIN') return [];
    const emp = employees.find((e) => e.id === empId || e.realId === empId);
    const realId = emp?.realId || empId;
    const res = await apiRequest(`/employees/${realId}/activity`);
    if (res?.success && Array.isArray(res.data)) {
      return res.data.map((log) => {
        let parsedMeta = log.metadata;
        if (typeof log.metadata === 'string') {
          try {
            parsedMeta = JSON.parse(log.metadata);
          } catch {
            parsedMeta = log.metadata;
          }
        }
        return {
          id: log.id,
          action: log.action,
          entityType: log.entityType,
          entityId: log.entityId,
          metadata: parsedMeta,
          performedBy: log.user?.employee?.name || log.user?.email || 'System / Staff',
          time: log.createdAt ? formatDateTimeIST(log.createdAt) : 'Recent',
          createdAt: log.createdAt,
        };
      });
    }
    return [];
  };

  // Department & Role Management API Integrations
  const fetchDepartments = useCallback(async () => {
    try {
      const res = await apiRequest('/departments');
      if (res?.success && res.data) {
        setDepartments(res.data);
      }
      return res;
    } catch (err) {
      console.error('fetchDepartments Error:', err);
    }
  }, []);

  const createDepartment = async (payload) => {
    const res = await apiRequest('/departments', 'POST', payload);
    if (res?.success) {
      await fetchDepartments();
    }
    return res;
  };

  const updateDepartment = async (id, payload) => {
    const res = await apiRequest(`/departments/${id}`, 'PUT', payload);
    if (res?.success) {
      await fetchDepartments();
    }
    return res;
  };

  const deactivateDepartment = async (id, active) => {
    const res = await apiRequest(`/departments/${id}/status`, 'PATCH', { active });
    if (res?.success) {
      await fetchDepartments();
    }
    return res;
  };

  const fetchRoles = useCallback(async () => {
    try {
      const res = await apiRequest('/roles');
      if (res?.success && res.data) {
        setRoles(res.data);
      }
      return res;
    } catch (err) {
      console.error('fetchRoles Error:', err);
    }
  }, []);

  const createRole = async (payload) => {
    const res = await apiRequest('/roles', 'POST', payload);
    if (res?.success) {
      await fetchRoles();
      await fetchAllData();
    }
    return res;
  };

  const updateRole = async (id, payload) => {
    const res = await apiRequest(`/roles/${id}`, 'PUT', payload);
    if (res?.success) {
      await fetchRoles();
      await fetchAllData();
    }
    return res;
  };

  const deactivateRole = async (id, active) => {
    const res = await apiRequest(`/roles/${id}/status`, 'PATCH', { active });
    if (res?.success) {
      await fetchRoles();
    }
    return res;
  };

  // ========================================================
  return (
    <CrmContext.Provider
      value={{
        // Localization & Runtime Translation
        locale,
        setLocale,
        t,
        availableLanguages,
        contentBundle,
        loadContentBundle,

        // Auth & Role
        currentUser,
        currentRole,
        isAuthenticated,
        isLoadingAuth,
        sessionCheckError,
        retryAuthCheck: verifySession,
        isLoggingOut,
        login,
        logout,
        switchUser,
        hasPermission,
        fetchAllData,

        // Departments & Roles
        departments,
        fetchDepartments,
        createDepartment,
        updateDepartment,
        deactivateDepartment,

        roles,
        fetchRoles,
        createRole,
        updateRole,
        deactivateRole,

        // Domain Collections & Operations
        employees,
        employeesLoading,
        employeesError,
        fetchEmployees,
        addEmployee,
        getEmployeeKycSignedUrls,
        deleteEmployeeDocument,
        getEmployeeActivityLogs,
        getLoginLogoutActivity,
        getEmployeePassword,
        updateEmployee,
        deactivateEmployee,
        reactivateEmployee,
        updateEmployeePermissions,
        updateEmployeeVerification,

        attendance,
        checkedIn,
        isTodayCheckedIn,
        isTodayCompleted,
        todayAttendance,
        isSubmittingAttendance,
        toggleCheckIn,
        checkIn,
        checkOut,
        correctAttendance,
        isEndOfDayModalOpen,
        endOfDayTasks,
        closeEndOfDayModal,
        submitEndOfDayCheckOut,

        leaves,
        applyLeave,
        approveLeave,
        rejectLeave,

        tasks,
        addTask,
        updateTask,
        updateTaskStatus,
        addTaskComment,

        // Recurring Tasks / SOPs
        recurringTasks,
        fetchRecurringTasks,
        addRecurringTask,
        updateRecurringTask,
        toggleRecurringTaskStatus,
        deleteRecurringTask,
        generateRecurringTasks,

        leads,
        leadsLoading,
        leadsError,
        fetchLeads,
        addLead,
        updateLeadStatus,
        updateLead,
        deleteLead,

        products,
        addProduct,
        uploadProductDocument,
        replaceProductDocument,
        getProductDocumentSignedUrl,
        deleteProductDocument,

        messages,
        groups,
        sendMessage,
        getMessageAttachmentSignedUrl,
        createGroup,
        fetchConversationMessages,
        markConversationRead,
        markGroupRead,

        notifications,
        markNotificationRead,
        markAllNotificationsRead,

        systemSettings,
        updateSystemSettings,
        refreshSettingsAndAttendance,
        holidays,
        fetchHolidays,
        addHoliday,
        updateHoliday,
        deleteHoliday,
        auditLogs,

        // Reports
        generateMonthlyPayrollData,
        exportPayrollReportCSV,
        exportLeadsReportCSV,
      }}
    >
      {children}
    </CrmContext.Provider>
  );
}

export function useCrm() {
  const context = useContext(CrmContext);
  if (!context) {
    throw new Error('useCrm must be used within a CrmProvider');
  }
  return context;
}
