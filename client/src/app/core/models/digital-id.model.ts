/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

/** Mirrors the `api/digital-ids` DTOs. Dates are agency-local days; `*On` stamps are UTC. */

export type DigitalIdLevel = 'None' | 'Read' | 'Write';
export type DigitalIdHolderType = 'Staff' | 'Client';
export type DigitalIdStatus = 'Active' | 'Expired' | 'Revoked' | 'Inactive';
export type DigitalIdTemplate = 'Classic' | 'Modern' | 'Minimal';
export type DigitalIdLayout = 'card' | 'sheet';

export interface DigitalIdAccess {
  roleName: string;
  isSuperAdmin: boolean;
  accessLevel: DigitalIdLevel;
  /** See, download and print cards. */
  canView: boolean;
  /** Also make, revoke and reactivate cards. */
  canManage: boolean;
  canRegenerateQr: boolean;
  canManageSettings: boolean;
  /** May open their own card. */
  canViewOwn: boolean;
  officeId?: string | null;
}

export interface DigitalIdDesign {
  cardTitle: string;
  templateName: DigitalIdTemplate;
  primaryColor: string;
  accentColor: string;
  showPhoto: boolean;
  showDesignation: boolean;
  showOffice: boolean;
  showIssueDate: boolean;
  showExpiryDate: boolean;
  printBack: boolean;
  backText?: string | null;
}

export interface DigitalIdCardListItem {
  cardId: number;
  holderType: DigitalIdHolderType;
  holderName: string;
  holderCode: string;
  cardNumber: string;
  designation?: string | null;
  photoUrl?: string | null;
  agencyName: string;
  officeName?: string | null;
  issueDate: string;
  expiryDate?: string | null;
  status: DigitalIdStatus;
  isCurrent: boolean;
  revokedOn?: string | null;
  revokeReason?: string | null;
  lastVerifiedOn?: string | null;
}

/** What the card component draws. */
export interface IdCardView {
  holderName: string;
  holderCode: string;
  cardNumber: string;
  designation?: string | null;
  officeName?: string | null;
  agencyName: string;
  issueDate: string;
  expiryDate?: string | null;
  photoUrl?: string | null;
  logoUrl?: string | null;
  qrImage?: string | null;
  design: DigitalIdDesign;
}

export interface DigitalIdCard extends DigitalIdCardListItem, IdCardView {
  holderName: string;
  holderCode: string;
  cardNumber: string;
  designation?: string | null;
  officeName?: string | null;
  agencyName: string;
  issueDate: string;
  expiryDate?: string | null;
  photoUrl?: string | null;
  createdOn: string;
  createdByName?: string | null;
  revokedByName?: string | null;
  qrVersion: number;
  publicUrl?: string | null;
  qrMessage?: string | null;
}

export interface DigitalIdSummary {
  total: number;
  active: number;
  expired: number;
  revoked: number;
  inactive: number;
  staff: number;
  clients: number;
  expiringSoon: number;
}

export interface DigitalIdQuery {
  holderType?: DigitalIdHolderType;
  status?: DigitalIdStatus | '';
  search?: string;
  officeId?: string;
  issuedFrom?: string;
  issuedTo?: string;
  expiresFrom?: string;
  expiresTo?: string;
  includeHistory?: boolean;
  sortBy?: DigitalIdSort;
  sortDesc?: boolean;
  page?: number;
  pageSize?: number;
}
export type DigitalIdSort = 'name' | 'code' | 'status' | 'office' | 'issued' | 'expires';

export interface DigitalIdCandidate {
  holderId: number;
  holderName: string;
  roleName?: string | null;
  photoUrl?: string | null;
  officeName?: string | null;
  cardState: 'None' | 'Expired' | 'Revoked';
}

export interface GenerateDigitalId {
  holderType: DigitalIdHolderType;
  holderId: number;
  expiryDate?: string | null;
  designation?: string | null;
  photoBase64?: string | null;
}

export interface BulkGenerateResult {
  created: number;
  failed: number;
  cardIds: number[];
  errors: { holderId: number; message: string }[];
}

export interface DigitalIdEvent {
  eventType: string;
  detail?: string | null;
  actorName?: string | null;
  createdOn: string;
}

export interface UpdateDigitalIdDetails {
  setPhoto: boolean;
  photoBase64?: string | null;
  setDesignation: boolean;
  designation?: string | null;
}

export interface DigitalIdSettingsUpdate {
  staffIdPrefix: string;
  clientIdPrefix: string;
  staffCardTitle: string;
  clientCardTitle: string;
  templateName: DigitalIdTemplate;
  primaryColor: string;
  accentColor: string;
  staffValidityMonths: number | null;
  clientValidityMonths: number | null;
  invalidateInactiveHolders: boolean;
  qrRegeneratePolicy: 'Makers' | 'Admins' | 'SuperAdmin';
  showPhoto: boolean;
  showDesignation: boolean;
  showOffice: boolean;
  showIssueDate: boolean;
  showExpiryDate: boolean;
  printBack: boolean;
  backText: string | null;
  publicStaffEnabled: boolean;
  publicStaffPhoto: boolean;
  publicStaffCode: boolean;
  publicStaffDesignation: boolean;
  publicClientEnabled: boolean;
  publicClientPhoto: boolean;
  publicClientNameMode: 'Full' | 'FirstLastInitial' | 'Initials';
  publicClientCodeMode: 'Full' | 'Masked';
  staffCanViewOwn: boolean;
}

export interface DigitalIdSettings extends DigitalIdSettingsUpdate {
  adminAccess: DigitalIdLevel;
  managerAccess: DigitalIdLevel;
  updatedOn: string;
}

/** The answer to an anonymous QR scan. */
export interface PublicProfile {
  profileType: DigitalIdHolderType;
  displayName: string;
  idNumber?: string | null;
  designation?: string | null;
  photoUrl?: string | null;
  agencyName: string;
  agencyLogoUrl?: string | null;
  verificationStatus: string;
  validFrom: string;
  validUntil?: string | null;
  verifiedAtUtc: string;
}

/** Where the QR code of a card points: the agency's web address and the secret token. */
export interface ScannedCard {
  host: string;
  token: string;
}

/**
 * Reads the text of a QR code. Only `https://{agency}/public-profile/{43 letters or digits}` is accepted
 * (http only for localhost); everything else is not one of our cards and is never opened.
 */
export function parseCardUrl(text: string | null | undefined): ScannedCard | null {
  let url: URL;
  try {
    url = new URL((text ?? '').trim());
  } catch {
    return null;
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null;
  if (url.username || url.password) return null;
  const match = /^\/public-profile\/([A-Za-z0-9]{43})\/?$/.exec(url.pathname);
  return match ? { host: url.hostname, token: match[1] } : null;
}

export const DIGITAL_ID_STATUS_CLASS: Record<DigitalIdStatus, string> = {
  Active: 'bg-emerald-50 text-emerald-700',
  Expired: 'bg-amber-50 text-amber-700',
  Revoked: 'bg-red-50 text-red-700',
  Inactive: 'bg-slate-100 text-slate-600',
};

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? '').split(' ').filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
