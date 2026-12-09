/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

/**
 * AI Smart Scheduler (ADR-0012): mirrors the `api/smart-scheduler` DTOs (LLD §2.7).
 * Shift and time-off times are office wall-clock ("2026-12-09T09:00:00", no "Z") — shown as-is,
 * never converted. `*On` stamps are UTC with "Z". Run from / to are 'yyyy-MM-dd'.
 */

export type SmartAccessLevel = 'None' | 'Read' | 'Write';
export type SmartGoal = 'Balanced' | 'Continuity' | 'LowCost' | 'LeastTravel' | 'Custom';
export type SmartOvertimePolicy = 'Allow' | 'Avoid' | 'Prohibit';
export type SmartCompliancePolicy = 'Ignore' | 'Warn' | 'Block';
export type SmartRunStatus = 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';
export type SmartProposalStatus = 'Proposed' | 'Unfilled' | 'Rejected' | 'Applied' | 'Stale' | 'Failed';
export type SmartApplyOutcome = 'Applied' | 'Stale' | 'Failed';
export type SmartWeekday = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';

export interface SmartSchedulerAccess {
  /** The platform enabled the Smart Scheduler for this agency (master DB). */
  entitled: boolean;
  /** The agency's own switch (Settings → Smart Scheduler). */
  enabled: boolean;
  roleName: string;
  accessLevel: SmartAccessLevel;
  isSuperAdmin: boolean;
  /** Run, view results and history, rank replacements. */
  canView: boolean;
  /** Reject / choose proposals, settings, time off and limits. */
  canManage: boolean;
  /** Write here and Write on scheduling: apply proposals, assign a replacement. */
  canApply: boolean;
  canManageAccess: boolean;
  /** Ask AI and the run summary can be used. */
  aiAvailable: boolean;
  /** The caller's office (null for SuperAdmin, who picks one). */
  officeId: string | null;
}

export interface SmartWeights {
  continuity: number;
  compatibility: number;
  travel: number;
  overtime: number;
  workload: number;
  cost: number;
}

/** Body of PUT settings. */
export interface SmartSchedulerSettingsUpdate {
  enabled: boolean;
  defaultGoal: SmartGoal;
  weights: SmartWeights;
  maxTravelKm: number;
  bufferMinutes: number;
  maxHoursPerDay: number;
  maxHoursPerWeek: number;
  overtimeWeeklyHours: number;
  overtimePolicy: SmartOvertimePolicy;
  maxNewVisitsPerCaregiver: number;
  defaultHorizonDays: number;
  maxHorizonDays: number;
  replanAssignedDefault: boolean;
  respectPreferred: boolean;
  compliancePolicy: SmartCompliancePolicy;
  notifyCaregiversOnApply: boolean;
  aiAssistEnabled: boolean;
  runRetentionDays: number;
}

export interface SmartSchedulerSettings extends SmartSchedulerSettingsUpdate {
  recommendedWeights: SmartWeights;
  adminAccess: SmartAccessLevel;
  managerAccess: SmartAccessLevel;
  updatedOn: string | null;
}

export interface SmartSchedulerAccessUpdate {
  adminAccess?: SmartAccessLevel;
  managerAccess?: SmartAccessLevel;
}

export interface SmartIdName {
  id: number;
  name: string;
}

export interface SmartAiRule {
  clientId: number;
  clientName: string;
  /** Sun … Sat; empty = every day. */
  weekdays: SmartWeekday[];
  requireAttributes: SmartIdName[];
  requireCaregiver: SmartIdName | null;
  avoidCaregivers: SmartIdName[];
}

/** POST ai/parse: what the AI understood (shown as removable chips). */
export interface SmartAiParse {
  goal: SmartGoal | null;
  weights: SmartWeights | null;
  onlyClients: SmartIdName[] | null;
  onlyServiceTypes: SmartIdName[] | null;
  rules: SmartAiRule[];
  notUnderstood: string[];
}

/** A per-client instruction sent with a run (ids only). */
export interface SmartRule {
  clientId: number;
  weekdays?: SmartWeekday[] | null;
  requireAttributeIds?: number[] | null;
  requireUserId?: number | null;
  avoidUserIds?: number[] | null;
}

export interface SmartRunOptions {
  replanAssigned: boolean;
  clientIds?: number[] | null;
  serviceTypeIds?: number[] | null;
  rules?: SmartRule[] | null;
}

/** Body of POST runs. */
export interface StartSmartRunRequest {
  officeId?: string | null;
  /** 'yyyy-MM-dd' office dates, inclusive. */
  from: string;
  to: string;
  goal: SmartGoal | null;
  weights?: SmartWeights | null;
  replanAssigned: boolean;
  clientIds?: number[] | null;
  serviceTypeIds?: number[] | null;
  rules?: SmartRule[] | null;
  aiPrompted: boolean;
}

export interface SmartScheduleRun {
  runId: number;
  officeId: string;
  officeName: string | null;
  requestedByUserId: number;
  requestedByName: string | null;
  from: string;
  to: string;
  goal: SmartGoal;
  weights: SmartWeights;
  options: SmartRunOptions;
  aiPrompted: boolean;
  status: SmartRunStatus;
  shiftCount: number;
  proposedCount: number;
  unfilledCount: number;
  appliedCount: number;
  overtimeMinutes: number | null;
  travelKm: number | null;
  continuityPct: number | null;
  /** Null unless the caller may apply. */
  estimatedMargin: number | null;
  durationMs: number | null;
  summary: string | null;
  error: string | null;
  createdOn: string;
  startedOn: string | null;
  completedOn: string | null;
}

export interface SmartFactor {
  name: string;
  points: number;
  max: number;
  reason: string;
}

export interface SmartAlternative {
  userId: number;
  fullName: string;
  score: number;
  reason: string;
}

export interface SmartScheduleProposal {
  proposalId: number;
  scheduleId: number;
  title: string | null;
  clientId: number | null;
  clientName: string | null;
  serviceTypeName: string | null;
  /** Office wall-clock. */
  start: string;
  end: string;
  currentUserId: number | null;
  currentName: string | null;
  proposedUserId: number | null;
  proposedName: string | null;
  score: number | null;
  factors: SmartFactor[];
  warnings: string[];
  alternatives: SmartAlternative[];
  unfilledReason: string | null;
  status: SmartProposalStatus;
  statusMessage: string | null;
  decidedOn: string | null;
}

export interface SmartCaregiverShift {
  proposalId: number;
  scheduleId: number;
  start: string;
  end: string;
  clientName: string | null;
  proposalStatus: SmartProposalStatus;
}

export interface SmartCaregiverPlan {
  userId: number;
  fullName: string;
  weekHoursBefore: number;
  weekHoursAfter: number;
  overtimeMinutes: number;
  shifts: SmartCaregiverShift[];
}

export interface SmartApplyItem {
  proposalId: number;
  scheduleId: number;
  outcome: SmartApplyOutcome;
  message: string | null;
}

export interface SmartApplyResult {
  applied: number;
  stale: number;
  failed: number;
  items: SmartApplyItem[];
}

export interface SmartRescueShift {
  scheduleId: number;
  title: string | null;
  clientName: string | null;
  start: string;
  end: string;
  currentUserId: number | null;
  currentName: string | null;
  isOpen: boolean;
  status: string;
}

export interface SmartRescueCandidate {
  userId: number;
  fullName: string;
  score: number;
  factors: SmartFactor[];
  warnings: string[];
}

export interface SmartRescueExcluded {
  userId: number;
  fullName: string;
  reasons: string[];
}

export interface SmartRescue {
  shift: SmartRescueShift;
  candidates: SmartRescueCandidate[];
  excluded: SmartRescueExcluded[];
}

export interface SmartAssignOutcome {
  /** Applied or Stale. */
  outcome: 'Applied' | 'Stale';
  message: string | null;
}

export interface SmartCaregiver {
  userId: number;
  fullName: string;
  hasLocation: boolean;
  hasAvailability: boolean;
  skillCount: number;
  /** Overrides; null = agency default. */
  maxHoursPerDay: number | null;
  maxHoursPerWeek: number | null;
  maxTravelKm: number | null;
  upcomingTimeOff: number;
}

export interface CaregiverLimitsUpdate {
  maxHoursPerDay: number | null;
  maxHoursPerWeek: number | null;
  maxTravelKm: number | null;
}

export interface CaregiverTimeOff {
  timeOffId: number;
  userId: number;
  fullName: string;
  /** Office wall-clock. */
  start: string;
  end: string;
  reason: string | null;
  status: 'Approved' | 'Cancelled';
}

/** Body of POST / PUT time-off (wall-clock 'yyyy-MM-ddTHH:mm:00', no "Z"). */
export interface SaveCaregiverTimeOff {
  userId: number;
  start: string;
  end: string;
  reason?: string | null;
}

export interface SmartRunQuery {
  officeId?: string | null;
  status?: SmartRunStatus | '';
  page?: number;
  pageSize?: number;
}

export interface SmartProposalQuery {
  status?: SmartProposalStatus | '';
  page?: number;
  pageSize?: number;
}

export interface SmartTimeOffQuery {
  officeId?: string | null;
  userId?: number | null;
  from?: string | null;
  to?: string | null;
  includeCancelled?: boolean;
  page?: number;
  pageSize?: number;
}

// ------------------------------------------------------------------ labels / helpers

export const SMART_GOALS: { value: SmartGoal; label: string; hint: string }[] = [
  { value: 'Balanced', label: 'Balanced', hint: 'The recommended mix of continuity, fit, travel, overtime, workload and cost.' },
  { value: 'Continuity', label: 'Continuity first', hint: 'Prefer caregivers the client prefers or has seen before.' },
  { value: 'LowCost', label: 'Lowest overtime & cost', hint: 'Avoid overtime and favour the best margin.' },
  { value: 'LeastTravel', label: 'Least travel', hint: 'Prefer caregivers who live closest to the client.' },
  { value: 'Custom', label: 'Custom', hint: 'Set your own weights.' },
];

export const SMART_WEIGHT_KEYS: { key: keyof SmartWeights; label: string; hint: string }[] = [
  { key: 'continuity', label: 'Continuity', hint: 'Preferred by the client or seen them before' },
  { key: 'compatibility', label: 'Compatibility', hint: 'Care needs, language, gender, rating' },
  { key: 'travel', label: 'Travel', hint: 'Distance from home to the client' },
  { key: 'overtime', label: 'Overtime', hint: 'Stay under the weekly overtime threshold' },
  { key: 'workload', label: 'Workload', hint: 'Spread hours fairly' },
  { key: 'cost', label: 'Cost', hint: 'Margin of the visit' },
];

export const SMART_WEEKDAYS: SmartWeekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const SMART_PROPOSAL_STATUSES: SmartProposalStatus[] = ['Proposed', 'Applied', 'Rejected', 'Stale', 'Failed', 'Unfilled'];
export const SMART_RUN_STATUSES: SmartRunStatus[] = ['Queued', 'Running', 'Completed', 'Failed', 'Cancelled'];

export function smartGoalLabel(goal: string | null | undefined): string {
  return SMART_GOALS.find((g) => g.value === goal)?.label ?? goal ?? '';
}

export function isRunFinished(status: SmartRunStatus | null | undefined): boolean {
  return status === 'Completed' || status === 'Failed' || status === 'Cancelled';
}

export function runStatusClass(status: SmartRunStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700';
    case 'Failed':
      return 'bg-red-50 text-red-700';
    case 'Cancelled':
      return 'bg-slate-100 text-slate-500';
    case 'Running':
      return 'bg-brand-50 text-brand-700';
    default:
      return 'bg-amber-50 text-amber-700';
  }
}

export function proposalStatusClass(status: SmartProposalStatus | string): string {
  switch (status) {
    case 'Applied':
      return 'bg-emerald-50 text-emerald-700';
    case 'Rejected':
      return 'bg-slate-100 text-slate-500';
    case 'Stale':
      return 'bg-amber-50 text-amber-700';
    case 'Failed':
      return 'bg-red-50 text-red-700';
    case 'Unfilled':
      return 'bg-rose-50 text-rose-700';
    default:
      return 'bg-brand-50 text-brand-700';
  }
}

export function scoreClass(score: number | null | undefined): string {
  const s = score ?? 0;
  if (s >= 75) return 'bg-emerald-600 text-white';
  if (s >= 50) return 'bg-amber-500 text-white';
  return 'bg-slate-400 text-white';
}

/** The best reasons first: factors with a reason, by points earned. */
export function topReasons(factors: SmartFactor[] | null | undefined, n = 3): string[] {
  return [...(factors ?? [])]
    .filter((f) => !!f.reason)
    .sort((a, b) => b.points - a.points)
    .slice(0, n)
    .map((f) => f.reason);
}

/** UTC stamp without a zone marker → with "Z" (so the DatePipe shows local time). */
export function smartUtc(value: string | null | undefined): string | null {
  if (!value) return null;
  return /(Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : value + 'Z';
}

/** 'yyyy-MM-ddTHH:mm' (datetime-local) → 'yyyy-MM-ddTHH:mm:00' wall-clock for the API. */
export function toWallSeconds(local: string): string {
  const v = (local || '').slice(0, 16);
  return v.length === 16 ? `${v}:00` : v;
}

/** Wall-clock '2026-12-09T09:00:00' → '2026-12-09T09:00' for a datetime-local input. */
export function toLocalInput(wall: string | null | undefined): string {
  return (wall || '').slice(0, 16);
}

/** Why the Smart Scheduler page can't be used, or '' when it can. */
export function smartBlockedMessage(a: SmartSchedulerAccess | null): string {
  if (!a) return 'Could not check your Smart Scheduler access. Try again later.';
  if (!a.entitled) return 'The Smart Scheduler is not enabled for your agency. Contact support to ask about it.';
  if (!a.canView) return 'You do not have access to the Smart Scheduler.';
  if (!a.enabled) return 'The Smart Scheduler is switched off for your agency. It can be turned on in Settings → Smart Scheduler.';
  return '';
}
