/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Developed by : Jasmeet Singh  (Full Stack Software Engineer)
   NOTE TO DEVELOPERS: Do NOT change functionality without full knowledge of the
   SaaS architecture. PLEASE FIRST DISCUSS WITH SOFTWARE ENGINEER JASMEET SINGH.
   ============================================================================= */

import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SAFETY_DISCLAIMER, SafetyAccess } from '../../../core/models/safety.model';

/** Why a Safety page can't be used, or '' when it can. */
export function safetyBlockedMessage(a: SafetyAccess | null): string {
  if (!a) return 'Could not check your Safety Intelligence access. Try again later.';
  if (!a.entitled) return 'Safety Intelligence is not enabled for your agency. Contact support to ask about it.';
  if (!a.canView) return 'You do not have access to Safety Intelligence.';
  if (!a.monitoringEnabled) return 'Safety monitoring is switched off for your agency. It can be turned on in Settings → Safety.';
  return '';
}

/** The disclaimer banner shown on every Safety page. */
@Component({
  selector: 'app-safety-disclaimer',
  template: `
    <div class="mt-4 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800" role="note">
      <svg class="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21a9 9 0 100-18 9 9 0 000 18zM12 8h.01M11 11.5h1V16h1" /></svg>
      <p>{{ text() || fallback }}</p>
    </div>
  `,
})
export class SafetyDisclaimer {
  /** Server-supplied text (dashboard); the built-in wording otherwise. */
  readonly text = input<string | null | undefined>('');
  readonly fallback = SAFETY_DISCLAIMER;
}

/** Shown instead of a Safety page when the agency or role can't use it. */
@Component({
  selector: 'app-safety-blocked',
  imports: [RouterLink],
  template: `
    <div class="wp-card mt-6 text-center">
      <p class="text-sm text-slate-600">{{ message() }}</p>
      @if (showSettings()) {
        <a routerLink="/dashboard/settings" [queryParams]="{ tab: 'safety' }" class="wp-link mt-3 inline-block text-sm">Open Settings → Safety</a>
      }
    </div>
  `,
})
export class SafetyBlocked {
  readonly message = input.required<string>();
  readonly showSettings = input(false);
}
