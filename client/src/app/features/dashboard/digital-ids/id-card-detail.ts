/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DIGITAL_ID_STATUS_CLASS, DigitalIdCard, DigitalIdEvent, UpdateDigitalIdDetails } from '../../../core/models/digital-id.model';
import { smartUtc } from '../../../core/models/smart-scheduler.model';
import { DigitalIdService } from '../../../core/services/digital-id.service';
import { ToastService } from '../../../core/services/toast.service';
import { IdCard } from '../../../shared/ui/id-card/id-card';
import { CardPhotoPicker } from './card-photo-picker';

export type CardAction = 'download' | 'sheet' | 'print' | 'regenerate' | 'revoke' | 'reactivate';

const EVENT_LABELS: Record<string, string> = {
  CardCreated: 'Card created',
  QrGenerated: 'QR code created',
  QrRegenerated: 'QR code replaced',
  Downloaded: 'Downloaded / printed',
  Revoked: 'Revoked',
  Reactivated: 'Reactivated',
  DetailsChanged: 'Details changed',
  PublicVerified: 'QR code scanned',
};

/** Dialog with one card: front and back, actions, photo / designation and history. */
@Component({
  selector: 'app-id-card-detail',
  imports: [DatePipe, FormsModule, IdCard, CardPhotoPicker],
  templateUrl: './id-card-detail.html',
})
export class IdCardDetail {
  private readonly service = inject(DigitalIdService);
  private readonly toast = inject(ToastService);

  readonly cardId = input.required<number>();
  /** Bump to reload (after an action of the list page). */
  readonly version = input(0);
  readonly closed = output<void>();
  readonly action = output<{ action: CardAction; card: DigitalIdCard }>();
  readonly changed = output<void>();

  readonly access = this.service.access;
  readonly statusClass = DIGITAL_ID_STATUS_CLASS;
  readonly utc = smartUtc;

  readonly card = signal<DigitalIdCard | null>(null);
  readonly events = signal<DigitalIdEvent[]>([]);
  readonly error = signal('');
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly designation = signal('');
  readonly photo = signal<string | null>(null);
  readonly resetPhoto = signal(false);

  constructor() {
    effect(() => {
      this.cardId();
      this.version();
      untracked(() => this.load());
    });
  }

  load(): void {
    const id = this.cardId();
    this.error.set('');
    this.service.get(id).subscribe({
      next: (c) => id === this.cardId() && this.card.set(c),
      error: (err: Error) => this.error.set(err.message || 'Could not open the card.'),
    });
    this.service.events(id).subscribe({ next: (e) => id === this.cardId() && this.events.set(e), error: () => {} });
  }

  eventLabel(type: string): string {
    return EVENT_LABELS[type] ?? type;
  }

  /** Active and current: the only cards that can be printed or changed. */
  usable(c: DigitalIdCard): boolean {
    return c.isCurrent && c.status === 'Active';
  }

  copyLink(url: string): void {
    navigator.clipboard.writeText(url).then(
      () => this.toast.success('Link copied.'),
      () => this.toast.error('The link could not be copied.'),
    );
  }

  edit(c: DigitalIdCard): void {
    this.designation.set(c.designation ?? '');
    this.photo.set(null);
    this.resetPhoto.set(false);
    this.editing.set(true);
  }

  save(c: DigitalIdCard): void {
    const body: UpdateDigitalIdDetails = {
      setPhoto: !!this.photo() || this.resetPhoto(),
      photoBase64: this.resetPhoto() ? null : this.photo(),
      setDesignation: c.holderType === 'Staff' && this.designation().trim() !== (c.designation ?? ''),
      designation: this.designation().trim() || null,
    };
    if (!body.setPhoto && !body.setDesignation) return this.editing.set(false);
    this.saving.set(true);
    this.service.updateDetails(c.cardId, body).subscribe({
      next: (card) => {
        this.saving.set(false);
        this.editing.set(false);
        this.card.set(card);
        this.toast.success('ID card saved. Print it again to update the printed card.');
        this.changed.emit();
      },
      error: (err: Error) => {
        this.saving.set(false);
        this.toast.error(err.message || 'The card could not be saved.');
      },
    });
  }
}
