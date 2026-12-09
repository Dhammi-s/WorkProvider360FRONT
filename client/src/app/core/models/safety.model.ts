/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

/**
 * Safety Intelligence (ADR-0011): public alerts and reports near a visit in progress.
 * Mirrors the `api/safety` DTOs (LLD §2.8). Every DateTime is a UTC ISO string ending in 'Z'.
 */

export type SafetyAccessLevel = 'None' | 'Read' | 'Write';
export type SafetyWeatherSeverity = 'Minor' | 'Moderate' | 'Severe' | 'Extreme';
export type SafetyCapability = 'Incident' | 'Density';
export type SafetySessionStatus = 'Active' | 'NoLocation' | 'Paused' | 'Stopped' | 'Ended';
export type SafetyLocationSource = 'Client' | 'ClockIn';
export type SafetyCategory = 'Weather' | 'Earthquake' | 'FireEms' | 'Police' | 'Hazard' | 'Other';
export type SafetyVerification = 'Official' | 'Verified' | 'Automatic' | 'Unverified';
export type SafetyMatchType = 'Radius' | 'Area';
export type SafetyAlertStatus = 'Open' | 'Acknowledged' | 'Dismissed';

/** Shown on every Safety page. */
export const SAFETY_DISCLAIMER =
  'Safety Intelligence shows public alerts and reports near a visit. It is not an emergency service and does not mean anyone is in danger. In an emergency call 911.';

/** Shown wherever device density would appear. */
export const SAFETY_DENSITY_UNAVAILABLE = 'Unavailable — no licensed device-density provider is configured';

export interface SafetyAccess {
  entitled: boolean;
  monitoringEnabled: boolean;
  roleName: string;
  accessLevel: SafetyAccessLevel;
  isSuperAdmin: boolean;
  canView: boolean;
  canManage: boolean;
  canManageAccess: boolean;
}

export interface SafetyProvider {
  key: string;
  name: string;
  capability: SafetyCapability;
  configured: boolean;
  enabled: boolean;
}

/** The editable scalar settings (body of PUT settings). */
export interface SafetySettingsUpdate {
  monitoringEnabled: boolean;
  incidentMonitoringEnabled: boolean;
  densityMonitoringEnabled: boolean;
  radiusMeters: number;
  intervalMinutes: number;
  minWeatherSeverity: SafetyWeatherSeverity;
  minEarthquakeMagnitude: number;
  earthquakeRadiusKm: number;
  alertOnUnverified: boolean;
  notifyCaregiver: boolean;
  sendEmail: boolean;
  incidentRetentionDays: number;
  logRetentionDays: number;
  densityRetentionDays: number;
}

export interface SafetySettings extends SafetySettingsUpdate {
  adminAccess: SafetyAccessLevel;
  managerAccess: SafetyAccessLevel;
  updatedOn: string | null;
  providers: SafetyProvider[];
  densityProvider: { key: string; available: boolean; message: string };
}

export interface SafetyAccessUpdate {
  adminAccess?: SafetyAccessLevel;
  managerAccess?: SafetyAccessLevel;
}

export interface SafetyProviderStatus {
  key: string;
  name: string;
  capability: SafetyCapability;
  enabled: boolean;
  configured: boolean;
  lastRunOn: string | null;
  lastSuccessOn: string | null;
  lastOutcome: string | null;
  isStale: boolean;
}

export interface SafetyDashboard {
  activeSessions: number;
  noLocationSessions: number;
  pausedSessions: number;
  openAlerts: number;
  alertsLast24h: number;
  officialNearActive: number;
  unverifiedNearActive: number;
  providers: SafetyProviderStatus[];
  densityAvailable: boolean;
  densityMessage: string;
  disclaimer: string;
}

export interface SafetySession {
  sessionId: number;
  timeEntryId: number | null;
  scheduleId: number;
  userId: number;
  caregiverName: string | null;
  clientId: number | null;
  customerName: string | null;
  scheduleTitle: string | null;
  officeId: number | null;
  officeName: string | null;
  status: SafetySessionStatus;
  endReason: string | null;
  latitude: number | null;
  longitude: number | null;
  locationSource: SafetyLocationSource | null;
  cellKey: string | null;
  radiusMeters: number | null;
  clockInUtc: string | null;
  startedOn: string | null;
  endedOn: string | null;
  lastCheckOn: string | null;
  nextCheckOn: string | null;
  checkCount: number;
  consecutiveFailures: number;
  openAlerts: number;
  officialIncidents: number;
  unverifiedIncidents: number;
}

export interface SafetyIncident {
  incidentId: number;
  providerKey: string;
  category: SafetyCategory;
  eventType: string | null;
  title: string;
  description: string | null;
  areaDescription: string | null;
  latitude: number | null;
  longitude: number | null;
  severity: string | null;
  certainty: string | null;
  urgency: string | null;
  magnitude: number | null;
  verificationStatus: SafetyVerification;
  providerStatus: string | null;
  isCancelled: boolean;
  occurredUtc: string | null;
  effectiveUtc: string | null;
  expiresUtc: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  firstSeenOn: string | null;
  lastSeenOn: string | null;
  distanceMeters: number | null;
  matchType: SafetyMatchType | null;
  sessionCount: number | null;
}

export interface SafetyAlert {
  alertId: number;
  sessionId: number;
  incidentId: number;
  scheduleId: number;
  caregiverUserId: number;
  caregiverName: string | null;
  customerName: string | null;
  officeId: number | null;
  severity: string | null;
  verificationStatus: SafetyVerification;
  title: string;
  message: string | null;
  status: SafetyAlertStatus;
  closedByUserId: number | null;
  closedByName: string | null;
  closedOn: string | null;
  resolutionNote: string | null;
  createdOn: string;
  eventType: string | null;
  category: SafetyCategory;
  sourceName: string | null;
  sourceUrl: string | null;
  isCancelled: boolean;
  expiresUtc: string | null;
}

export interface SafetySessionDetail {
  session: SafetySession;
  incidents: SafetyIncident[];
  alerts: SafetyAlert[];
}

export interface SafetyAlertRecipient {
  userId: number;
  fullName: string;
  isCaregiver: boolean;
  notifiedOn: string | null;
}

export interface SafetyAlertDetail {
  alert: SafetyAlert;
  incident: SafetyIncident | null;
  session: SafetySession | null;
  recipients: SafetyAlertRecipient[];
}

export interface SafetyDensityHistory {
  available: boolean;
  message: string;
  snapshots: unknown[];
  baseline: { hourOfWeek: number; averageEstimate: number; samples: number }[];
}

export interface SafetySessionQuery {
  status?: SafetySessionStatus | '';
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface SafetyIncidentQuery {
  verification?: SafetyVerification | '';
  category?: SafetyCategory | '';
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface SafetyAlertQuery {
  status?: SafetyAlertStatus | '';
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export const SAFETY_VERIFICATIONS: { value: SafetyVerification; label: string }[] = [
  { value: 'Official', label: 'Official alert' },
  { value: 'Verified', label: 'Verified' },
  { value: 'Automatic', label: 'Automatic (not reviewed)' },
  { value: 'Unverified', label: 'Unverified report' },
];

export const SAFETY_CATEGORIES: { value: SafetyCategory; label: string }[] = [
  { value: 'Weather', label: 'Weather' },
  { value: 'Earthquake', label: 'Earthquake' },
  { value: 'FireEms', label: 'Fire / EMS' },
  { value: 'Police', label: 'Police' },
  { value: 'Hazard', label: 'Hazard' },
  { value: 'Other', label: 'Other' },
];

export const SAFETY_WEATHER_SEVERITIES: SafetyWeatherSeverity[] = ['Minor', 'Moderate', 'Severe', 'Extreme'];

export function verificationLabel(v: SafetyVerification | string | null | undefined): string {
  return SAFETY_VERIFICATIONS.find((x) => x.value === v)?.label ?? (v || '—');
}

/** Badge classes per verification level. */
export function verificationClass(v: SafetyVerification | string | null | undefined): string {
  switch (v) {
    case 'Official':
      return 'bg-red-50 text-red-700';
    case 'Verified':
      return 'bg-rose-50 text-rose-700';
    case 'Automatic':
      return 'bg-amber-50 text-amber-700';
    default:
      return 'bg-slate-100 text-slate-600 border border-dashed border-slate-300';
  }
}

export function categoryLabel(c: SafetyCategory | string | null | undefined): string {
  return SAFETY_CATEGORIES.find((x) => x.value === c)?.label ?? (c || '—');
}

export function sessionStatusLabel(s: SafetySessionStatus | string | null | undefined): string {
  switch (s) {
    case 'NoLocation':
      return 'Location unavailable';
    case 'Paused':
      return 'Paused';
    case 'Stopped':
      return 'Stopped';
    case 'Ended':
      return 'Ended';
    case 'Active':
      return 'Monitoring';
    default:
      return s || '—';
  }
}

export function sessionStatusClass(s: SafetySessionStatus | string | null | undefined): string {
  switch (s) {
    case 'Active':
      return 'bg-emerald-50 text-emerald-700';
    case 'NoLocation':
      return 'bg-amber-50 text-amber-700';
    case 'Paused':
      return 'bg-sky-50 text-sky-700';
    default:
      return 'bg-slate-100 text-slate-500';
  }
}

export function alertStatusClass(s: SafetyAlertStatus | string | null | undefined): string {
  switch (s) {
    case 'Open':
      return 'bg-red-50 text-red-700';
    case 'Acknowledged':
      return 'bg-emerald-50 text-emerald-700';
    default:
      return 'bg-slate-100 text-slate-500';
  }
}

export function locationSourceLabel(s: SafetyLocationSource | string | null | undefined): string {
  switch (s) {
    case 'Client':
      return 'Client address';
    case 'ClockIn':
      return 'Clock-in GPS';
    default:
      return 'Not available';
  }
}

/** "350 m" / "2.4 km". */
export function formatDistance(m: number | null | undefined): string {
  if (m == null) return '';
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

/** Make sure a server UTC timestamp parses as UTC (adds 'Z' when the server omitted it). */
export function safetyUtc(value: string | null | undefined): string | null {
  if (!value) return null;
  return /(Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : value + 'Z';
}
