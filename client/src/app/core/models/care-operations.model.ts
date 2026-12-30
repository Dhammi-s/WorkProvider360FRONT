/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

/** Mirrors the care operations DTOs. Dates are 'yyyy-MM-dd'; `*Utc` / `*On` stamps are UTC. */

// ------------------------------------------------------------------ access + settings

/** Self = a caregiver who only works with their own records. */
export type CareLevel = 'None' | 'Read' | 'Write' | 'Self';
/** What a Super Admin can give to Admins and Managers. */
export type CareRoleLevel = 'None' | 'Read' | 'Write';
export type CareFeature = 'carePlans' | 'credentials' | 'mileage' | 'payroll' | 'clockChecks';
export type MileageUnit = 'Miles' | 'Km';

export interface CareAccess extends Record<CareFeature, CareLevel> {
  /** False while the agency's database does not have the feature yet. */
  available: boolean;
  canManageSettings: boolean;
  officeId?: string | null;
  locationCheckEnabled: boolean;
  locationRadiusMeters: number;
  offlineClockEnabled: boolean;
  offlineClockMaxHours: number;
  mileageUnit: MileageUnit;
  mileageRate: number;
}

export interface CareSettings {
  adminCarePlanAccess: CareRoleLevel;
  managerCarePlanAccess: CareRoleLevel;
  adminCredentialAccess: CareRoleLevel;
  managerCredentialAccess: CareRoleLevel;
  adminMileageAccess: CareRoleLevel;
  managerMileageAccess: CareRoleLevel;
  adminPayrollAccess: CareRoleLevel;
  managerPayrollAccess: CareRoleLevel;
  locationCheckEnabled: boolean;
  locationRadiusMeters: number;
  offlineClockEnabled: boolean;
  offlineClockMaxHours: number;
  /** Days before the expiry date, e.g. "30,7,0". */
  credentialReminderDays: string;
  mileageUnit: MileageUnit;
  mileageRate: number;
}

/** "30, 7 ,0" → "30,7,0" (largest first, no doubles); null when it is not a list of whole days. */
export function parseReminderDays(text: string): string | null {
  const parts = (text ?? '').split(',').map((p) => p.trim());
  if (!parts.length || parts.some((p) => !/^\d{1,3}$/.test(p))) return null;
  return [...new Set(parts.map(Number))].sort((a, b) => b - a).join(',');
}

// ------------------------------------------------------------------ clock checks

export type ClockPhase = 'ClockIn' | 'ClockOut';
export type ClockCheckResult = 'Inside' | 'Outside' | 'NoLocation' | 'NoClientLocation' | 'Refused';
export type ClockCheckFilter = 'Open' | 'Reviewed' | 'All';

export interface ClockCheck {
  checkId: number;
  scheduleId: number;
  visitTitle: string;
  clientId?: number | null;
  clientName?: string | null;
  userId: number;
  userName: string;
  officeId?: string | null;
  officeName?: string | null;
  phase: ClockPhase;
  result: ClockCheckResult;
  distanceMeters?: number | null;
  radiusMeters?: number | null;
  wasOffline: boolean;
  clockUtc: string;
  detail?: string | null;
  needsReview: boolean;
  reviewedByName?: string | null;
  reviewedOn?: string | null;
  reviewNote?: string | null;
  createdOn: string;
}

/** One clock event recorded without a connection (sent by the mobile app). */
export interface OfflineClockEvent {
  eventId: string;
  scheduleId: number;
  phase: ClockPhase;
  deviceTimeUtc: string;
  latitude?: number | null;
  longitude?: number | null;
  signatureBase64?: string | null;
  signedByName?: string | null;
}

export interface OfflineClockRequest {
  deviceNowUtc: string;
  events: OfflineClockEvent[];
}

export interface OfflineClockResult {
  eventId: string;
  status: 'Applied' | 'Refused' | 'Retry';
  reason?: string | null;
}

/** The result of a clock check in plain words. */
export function clockCheckText(result: ClockCheckResult | string): string {
  switch (result) {
    case 'Inside':
      return 'Close enough to the client’s address';
    case 'Outside':
      return 'Too far from the client’s address';
    case 'NoLocation':
      return 'No location was sent by the device';
    case 'NoClientLocation':
      return 'The client’s address has no map position';
    case 'Refused':
      return 'Not saved as a clock time';
    default:
      return result;
  }
}

/** 85 → "85 m", 1240 → "1.2 km". */
export function distanceText(meters: number | null | undefined): string {
  if (meters == null) return '–';
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

// ------------------------------------------------------------------ care plans

export type CarePlanStatus = 'Active' | 'Archived';
export type CareTaskCategory =
  | 'PersonalCare'
  | 'Mobility'
  | 'Meals'
  | 'Medication'
  | 'Household'
  | 'Companionship'
  | 'Health'
  | 'Transport'
  | 'Other';
export type CareTimeOfDay = 'Any' | 'Morning' | 'Afternoon' | 'Evening' | 'Night';
export type VisitTaskStatus = 'Done' | 'NotDone';

export interface CarePlanRow {
  carePlanId: number;
  clientId: number;
  clientName: string;
  officeId?: string | null;
  officeName?: string | null;
  title: string;
  status: CarePlanStatus;
  startDate: string;
  endDate?: string | null;
  taskCount: number;
  updatedOn?: string | null;
  updatedByName?: string | null;
}

export interface CarePlanTask {
  /** null = a new task. */
  carePlanTaskId: number | null;
  category: CareTaskCategory;
  title: string;
  instructions?: string | null;
  /** Weekday bits: Monday 1 … Sunday 64 (127 = every day). */
  days: number;
  timeOfDay: CareTimeOfDay;
  isRequired: boolean;
}

export interface CarePlan extends CarePlanRow {
  goals?: string | null;
  notes?: string | null;
  tasks: CarePlanTask[];
}

export interface SaveCarePlan {
  clientId: number;
  title: string;
  goals: string | null;
  notes: string | null;
  startDate: string;
  endDate: string | null;
  tasks: CarePlanTask[];
}

export interface VisitTask {
  carePlanTaskId: number;
  carePlanTitle: string;
  category: CareTaskCategory;
  title: string;
  instructions?: string | null;
  timeOfDay: CareTimeOfDay;
  isRequired: boolean;
  status: VisitTaskStatus | null;
  note?: string | null;
  recordedByName?: string | null;
  recordedOn?: string | null;
}

export interface VisitTasks {
  scheduleId: number;
  canEdit: boolean;
  tasks: VisitTask[];
}

export interface VisitTaskResult {
  carePlanTaskId: number;
  status: VisitTaskStatus;
  note?: string | null;
}

export const CARE_TASK_CATEGORIES: { value: CareTaskCategory; label: string }[] = [
  { value: 'PersonalCare', label: 'Personal care' },
  { value: 'Mobility', label: 'Mobility' },
  { value: 'Meals', label: 'Meals' },
  { value: 'Medication', label: 'Medication reminder' },
  { value: 'Household', label: 'Household' },
  { value: 'Companionship', label: 'Companionship' },
  { value: 'Health', label: 'Health' },
  { value: 'Transport', label: 'Transport' },
  { value: 'Other', label: 'Other' },
];

export const CARE_TIMES_OF_DAY: { value: CareTimeOfDay; label: string }[] = [
  { value: 'Any', label: 'Any time' },
  { value: 'Morning', label: 'Morning' },
  { value: 'Afternoon', label: 'Afternoon' },
  { value: 'Evening', label: 'Evening' },
  { value: 'Night', label: 'Night' },
];

export const CARE_WEEKDAYS: { bit: number; label: string; name: string }[] = [
  { bit: 1, label: 'Mon', name: 'Monday' },
  { bit: 2, label: 'Tue', name: 'Tuesday' },
  { bit: 4, label: 'Wed', name: 'Wednesday' },
  { bit: 8, label: 'Thu', name: 'Thursday' },
  { bit: 16, label: 'Fri', name: 'Friday' },
  { bit: 32, label: 'Sat', name: 'Saturday' },
  { bit: 64, label: 'Sun', name: 'Sunday' },
];
export const EVERY_DAY = 127;
const WORKDAYS = 31;
const WEEKEND = 96;

export function careCategoryLabel(value: CareTaskCategory | string): string {
  return CARE_TASK_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export function careTimeLabel(value: CareTimeOfDay | string): string {
  return CARE_TIMES_OF_DAY.find((t) => t.value === value)?.label ?? value;
}

/** 127 → "Every day", 31 → "Monday to Friday", 5 → "Mon, Wed". */
export function daysText(mask: number): string {
  if (mask === EVERY_DAY) return 'Every day';
  if (mask === WORKDAYS) return 'Monday to Friday';
  if (mask === WEEKEND) return 'Weekend';
  return CARE_WEEKDAYS.filter((d) => mask & d.bit).map((d) => d.label).join(', ') || 'No day';
}

// ------------------------------------------------------------------ licences + certificates

export type CredentialType =
  | 'License'
  | 'CPR'
  | 'FirstAid'
  | 'BackgroundCheck'
  | 'TBTest'
  | 'DriversLicense'
  | 'AutoInsurance'
  | 'Training'
  | 'Other';
export type CredentialStatus = 'Valid' | 'Expiring' | 'Expired' | 'NoExpiry';

export interface Credential {
  credentialId: number;
  userId: number;
  userName: string;
  officeId?: string | null;
  officeName?: string | null;
  credentialType: CredentialType;
  name: string;
  number?: string | null;
  issuer?: string | null;
  issuedOn?: string | null;
  expiresOn?: string | null;
  daysLeft?: number | null;
  status: CredentialStatus;
  notes?: string | null;
  fileName?: string | null;
  updatedOn?: string | null;
}

export interface SaveCredential {
  userId: number;
  credentialType: CredentialType;
  name: string;
  number: string | null;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  notes: string | null;
}

export interface CredentialSummary {
  valid: number;
  expiring: number;
  expired: number;
  noExpiry: number;
}

export const CREDENTIAL_TYPES: { value: CredentialType; label: string }[] = [
  { value: 'License', label: 'Professional licence' },
  { value: 'CPR', label: 'CPR' },
  { value: 'FirstAid', label: 'First aid' },
  { value: 'BackgroundCheck', label: 'Background check' },
  { value: 'TBTest', label: 'TB test' },
  { value: 'DriversLicense', label: 'Driver’s licence' },
  { value: 'AutoInsurance', label: 'Car insurance' },
  { value: 'Training', label: 'Training' },
  { value: 'Other', label: 'Other' },
];

export const CREDENTIAL_STATUSES: { value: CredentialStatus; label: string }[] = [
  { value: 'Valid', label: 'Valid' },
  { value: 'Expiring', label: 'Expires soon' },
  { value: 'Expired', label: 'Expired' },
  { value: 'NoExpiry', label: 'No expiry date' },
];

export const CREDENTIAL_STATUS_CLASS: Record<CredentialStatus, string> = {
  Valid: 'bg-emerald-50 text-emerald-700',
  Expiring: 'bg-amber-50 text-amber-700',
  Expired: 'bg-red-50 text-red-700',
  NoExpiry: 'bg-slate-100 text-slate-600',
};

export function credentialTypeLabel(value: CredentialType | string): string {
  return CREDENTIAL_TYPES.find((t) => t.value === value)?.label ?? value;
}

export function credentialStatusLabel(value: CredentialStatus | string): string {
  return CREDENTIAL_STATUSES.find((s) => s.value === value)?.label ?? value;
}

/** "in 12 days", "today", "3 days ago"; '' without an expiry date. */
export function daysLeftText(days: number | null | undefined): string {
  if (days == null) return '';
  if (days === 0) return 'today';
  const n = Math.abs(days);
  const unit = n === 1 ? 'day' : 'days';
  return days > 0 ? `in ${n} ${unit}` : `${n} ${unit} ago`;
}

export const CREDENTIAL_FILE_MAX_BYTES = 5 * 1024 * 1024;

/** Why a file cannot be used, or '' when it can. The server also checks the content itself. */
export function credentialFileProblem(file: { name: string; size: number }): string {
  if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return 'Choose a PDF, JPG or PNG file.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > CREDENTIAL_FILE_MAX_BYTES) return 'The file is larger than 5 MB.';
  if (file.name.length > 200) return 'The file name is longer than 200 characters.';
  return '';
}

// ------------------------------------------------------------------ mileage

export type MileageStatus = 'Pending' | 'Approved' | 'Rejected';

export interface MileageEntry {
  mileageId: number;
  userId: number;
  userName: string;
  officeId?: string | null;
  officeName?: string | null;
  travelDate: string;
  fromText: string;
  toText: string;
  /** The visits the trip was between, when it was filled in from a suggestion. */
  fromScheduleId?: number | null;
  toScheduleId?: number | null;
  distance: number;
  unit: MileageUnit;
  rate: number;
  amount: number;
  note?: string | null;
  status: MileageStatus;
  decidedByName?: string | null;
  decidedOn?: string | null;
  decisionNote?: string | null;
  isExported: boolean;
  createdOn: string;
}

export interface SaveMileage {
  travelDate: string;
  fromText: string;
  toText: string;
  distance: number;
  note: string | null;
  fromScheduleId?: number | null;
  toScheduleId?: number | null;
}

export interface MileageSuggestion {
  fromScheduleId: number;
  toScheduleId: number;
  fromText: string;
  toText: string;
  /** As the crow flies: the road is longer. */
  straightLineDistance?: number | null;
  unit: MileageUnit;
}

export const MILEAGE_STATUS_CLASS: Record<MileageStatus, string> = {
  Pending: 'bg-amber-50 text-amber-700',
  Approved: 'bg-emerald-50 text-emerald-700',
  Rejected: 'bg-red-50 text-red-700',
};

export function unitShort(unit: MileageUnit | string | null | undefined): string {
  return unit === 'Km' ? 'km' : 'mi';
}

export function unitSingle(unit: MileageUnit | string | null | undefined): string {
  return unit === 'Km' ? 'km' : 'mile';
}

// ------------------------------------------------------------------ payroll

export type PayrollFormat = 'Summary' | 'Detail';

export interface PayrollNumbers {
  visits: number;
  regularHours: number;
  overtimeHours: number;
  totalHours: number;
  regularPay: number;
  overtimePay: number;
  mileageDistance: number;
  mileageAmount: number;
  totalPay: number;
}

export interface PayrollRow extends PayrollNumbers {
  userId: number;
  userName: string;
  email?: string | null;
  payrollId?: string | null;
  officeName?: string | null;
}

export interface PayrollPreview {
  from: string;
  to: string;
  approvedOnly: boolean;
  rows: PayrollRow[];
  totals: PayrollNumbers;
  mileageUnit: MileageUnit;
  warnings: string[];
}

export interface PayrollPeriod {
  from: string;
  to: string;
  approvedOnly: boolean;
  officeId?: string | null;
}

export interface PayrollExport {
  exportId: number;
  fromDate: string;
  toDate: string;
  format: PayrollFormat;
  approvedOnly: boolean;
  officeName?: string | null;
  people: number;
  totalHours: number;
  totalPay: number;
  createdByName?: string | null;
  createdOn: string;
}

export const PAYROLL_MAX_DAYS = 92;

/** Days from `from` up to and including `to` ('yyyy-MM-dd'); NaN when a date is missing. */
export function periodDays(from: string, to: string): number {
  const day = (v: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? '');
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : NaN;
  };
  return day(to) - day(from) + 1;
}

/** Why the period cannot be used, or '' when it can. */
export function periodProblem(from: string, to: string): string {
  const days = periodDays(from, to);
  if (Number.isNaN(days)) return 'Choose the first and the last day of the period.';
  if (days < 1) return 'The last day must not be before the first day.';
  if (days > PAYROLL_MAX_DAYS) return `The period can have at most ${PAYROLL_MAX_DAYS} days.`;
  return '';
}
