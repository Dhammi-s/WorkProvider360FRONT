/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { Component, OnDestroy, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { PublicProfile } from '../../core/models/digital-id.model';
import { DigitalIdService } from '../../core/services/digital-id.service';
import { PublicProfileResult } from '../../shared/ui/public-profile-result/public-profile-result';

/** Public page behind the QR code of an ID card: /public-profile/{token}. No sign-in needed. */
@Component({
  selector: 'app-public-profile',
  imports: [PublicProfileResult],
  template: `
    <main class="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-indigo-50 to-slate-50 px-4 py-10">
      <div class="w-full max-w-md">
        <app-public-profile-result [loading]="loading()" [profile]="profile()" [error]="error()" />
        @if (error()) {
          <button type="button" (click)="check()" class="wp-btn-ghost mt-4 w-full">Check again</button>
        }
        <p class="mt-6 text-center text-xs text-slate-400">Digital ID verification by WorkProvider360</p>
      </div>
    </main>
  `,
})
export class PublicProfilePage implements OnDestroy {
  private readonly service = inject(DigitalIdService);
  private readonly meta = inject(Meta);
  private token = '';

  readonly loading = signal(true);
  readonly profile = signal<PublicProfile | null>(null);
  readonly error = signal<unknown>(null);

  constructor() {
    // The address is a secret: keep it out of search engines and out of the Referer header.
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    this.meta.updateTag({ name: 'referrer', content: 'no-referrer' });
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((p) => {
        this.token = p.get('token') ?? '';
        this.check();
      });
  }

  ngOnDestroy(): void {
    this.meta.removeTag("name='robots'");
    this.meta.removeTag("name='referrer'");
  }

  check(): void {
    this.loading.set(true);
    this.profile.set(null);
    this.error.set(null);
    this.service.verify(this.token).subscribe({
      next: (p) => {
        this.profile.set(p);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(err);
        this.loading.set(false);
      },
    });
  }
}
