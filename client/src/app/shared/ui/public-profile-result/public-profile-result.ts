/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { apiErrorLines } from '../../../core/models/api-response.model';
import { PublicProfile, initialsOf } from '../../../core/models/digital-id.model';

interface Problem {
  title: string;
  text: string;
  tone: 'red' | 'amber';
}

/** Result of a QR check: the verified person, or why the card cannot be trusted. Used by the public page and the scanner. */
@Component({
  selector: 'app-public-profile-result',
  imports: [DatePipe],
  template: `
    @if (loading()) {
      <div class="py-16 text-center" role="status">
        <svg class="mx-auto h-8 w-8 animate-spin text-brand-600" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" /><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" /></svg>
        <p class="mt-3 text-sm text-slate-500">Checking this ID card…</p>
      </div>
    } @else if (profile(); as p) {
      <div class="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-100">
        <div class="bg-gradient-to-r from-[#2E1065] to-[#1D4ED8] px-6 pb-14 pt-5 text-center text-white">
          @if (p.agencyLogoUrl) { <img [src]="p.agencyLogoUrl" alt="" class="mx-auto mb-2 h-10 max-w-[160px] rounded-lg bg-white object-contain p-1" /> }
          <p class="text-sm font-bold">{{ p.agencyName }}</p>
        </div>
        <div class="-mt-11 px-6 pb-6 text-center">
          <div class="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-brand-50 text-2xl font-extrabold text-brand-800 shadow-card">
            @if (p.photoUrl) { <img [src]="p.photoUrl" [alt]="p.displayName" class="h-full w-full object-cover" /> } @else { {{ initials() }} }
          </div>
          <h1 class="mt-3 break-words text-xl font-extrabold tracking-tight text-slate-900">{{ p.displayName }}</h1>
          @if (p.designation) { <p class="text-sm font-semibold text-[#1D4ED8]">{{ p.designation }}</p> }
          <p class="mx-auto mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-700">
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7" /></svg>
            Verified {{ p.profileType === 'Staff' ? 'staff member' : 'client' }}
          </p>
          <dl class="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-100 text-left text-sm">
            @if (p.idNumber) {
              <div class="flex justify-between gap-4 px-4 py-2.5"><dt class="text-slate-500">{{ p.profileType }} ID</dt><dd class="font-semibold text-slate-900">{{ p.idNumber }}</dd></div>
            }
            <div class="flex justify-between gap-4 px-4 py-2.5"><dt class="text-slate-500">Valid from</dt><dd class="font-semibold text-slate-900">{{ p.validFrom | date: 'mediumDate' }}</dd></div>
            <div class="flex justify-between gap-4 px-4 py-2.5"><dt class="text-slate-500">Valid until</dt><dd class="font-semibold text-slate-900">{{ p.validUntil ? (p.validUntil | date: 'mediumDate') : 'No expiry date' }}</dd></div>
          </dl>
          <p class="mt-4 text-xs text-slate-400">Checked {{ p.verifiedAtUtc | date: 'medium' }}. Compare the name and photo with the person in front of you.</p>
        </div>
      </div>
    } @else if (problem(); as e) {
      <div class="rounded-2xl bg-white p-8 text-center shadow-card ring-1 ring-slate-100" role="alert">
        <span class="mx-auto flex h-14 w-14 items-center justify-center rounded-full" [class]="e.tone === 'red' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'">
          <svg class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            @if (e.tone === 'red') { <path d="M6 6l12 12M18 6L6 18" /> } @else { <path d="M12 8v5m0 3h.01" /> }
          </svg>
        </span>
        <h1 class="mt-5 text-xl font-extrabold tracking-tight text-slate-900">{{ e.title }}</h1>
        <p class="mt-2 text-sm text-slate-600">{{ e.text }}</p>
      </div>
    }
  `,
})
export class PublicProfileResult {
  readonly loading = input(false);
  readonly profile = input<PublicProfile | null>(null);
  readonly error = input<unknown>(null);

  readonly initials = computed(() => initialsOf(this.profile()?.displayName));

  readonly problem = computed<Problem | null>(() => {
    const err = this.error();
    if (!err) return null;
    const contact = 'Please contact the agency if you need to confirm who this person is.';
    switch (apiErrorLines(err).errors[0]) {
      case 'REVOKED':
        return { tone: 'red', title: 'This ID card was cancelled', text: `The agency has withdrawn this card. Do not accept it as proof of identity. ${contact}` };
      case 'EXPIRED':
        return { tone: 'red', title: 'This ID card has expired', text: `The card is past its expiry date and is no longer valid. ${contact}` };
      case 'INACTIVE':
        return { tone: 'red', title: 'This ID card is not active', text: `The card is not valid at the moment. ${contact}` };
      case 'PROFILE_OFF':
        return { tone: 'amber', title: 'No public profile', text: `This agency does not show a public profile for this card. ${contact}` };
      case 'INVALID_QR':
        return { tone: 'red', title: 'QR code not recognised', text: `This code does not belong to a valid ID card. It may have been replaced by a newer one. ${contact}` };
      case 'RATE_LIMITED':
        return { tone: 'amber', title: 'Too many checks', text: 'Please wait a minute and scan the card again.' };
      default:
        return { tone: 'amber', title: 'The card could not be checked', text: 'Check your internet connection and try again.' };
    }
  });
}
