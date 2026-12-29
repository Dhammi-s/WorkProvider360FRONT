/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { IdCardView, initialsOf } from '../../../core/models/digital-id.model';

/**
 * A CR80 ID card on screen. Uses the same measures as the printed PDF (IdCardPdf.cs): `--u` is one PDF
 * point of a 242.65 pt wide card, so both always look alike at any size.
 */
@Component({
  selector: 'app-id-card',
  imports: [DatePipe],
  template: `
    <div class="frame" role="img" [attr.aria-label]="label()">
      <div class="card" [style.--p]="card().design.primaryColor" [style.--a]="card().design.accentColor" [class]="'card ' + card().design.templateName.toLowerCase()">
        @if (side() === 'front') {
          <div class="band"></div>
          <div class="head">
            @if (card().logoUrl) { <img class="logo" [src]="card().logoUrl" alt="" /> }
            <span class="agency">{{ card().agencyName }}</span>
          </div>
          <span class="title">{{ card().design.cardTitle }}</span>
          @if (card().design.showPhoto) {
            <div class="photo">
              @if (card().photoUrl) { <img [src]="card().photoUrl" alt="" /> } @else { {{ initials() }} }
            </div>
          }
          <div class="text" [class.nophoto]="!card().design.showPhoto && card().design.templateName !== 'Modern'">
            <p class="name">{{ card().holderName }}</p>
            @if (card().design.showDesignation && card().designation) { <p class="role">{{ card().designation }}</p> }
            <dl>
              <dt>ID no.</dt><dd>{{ card().holderCode }}</dd>
              @if (card().design.showOffice && card().officeName) { <dt>Office</dt><dd>{{ card().officeName }}</dd> }
              @if (card().design.showIssueDate) { <dt>Issued</dt><dd>{{ card().issueDate | date: 'MMM d, y' }}</dd> }
              @if (card().design.showExpiryDate) { <dt>Expires</dt><dd>{{ card().expiryDate ? (card().expiryDate | date: 'MMM d, y') : 'No expiry' }}</dd> }
            </dl>
          </div>
          <div class="qr">
            @if (card().qrImage) { <img [src]="card().qrImage" alt="QR code" /> } @else { <span>QR code</span> }
          </div>
          <div class="foot"></div>
        } @else {
          <div class="band back"></div>
          <div class="qr big">
            @if (card().qrImage) { <img [src]="card().qrImage" alt="QR code" /> } @else { <span>QR code</span> }
          </div>
          <p class="scan">Scan to verify</p>
          <div class="about">
            <p class="agency">{{ card().agencyName }}</p>
            <p class="note">{{ card().design.backText || defaultText }}</p>
          </div>
          <p class="number">Card {{ card().cardNumber }}</p>
        }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .frame { container-type: inline-size; width: 100%; }
    .card { --u: calc(100cqw / 242.65); position: relative; overflow: hidden; width: 100%; aspect-ratio: 85.6 / 53.98; background: #fff; color: #0f172a;
      border-radius: calc(var(--u) * 9); box-shadow: 0 10px 30px -12px rgba(15, 23, 42, .35), 0 0 0 1px rgba(15, 23, 42, .08); line-height: 1.15; }
    .card > * { position: absolute; margin: 0; }
    p, dl, dd { margin: 0; }
    .band { inset: 0 0 auto 0; height: calc(var(--u) * 38); background: linear-gradient(100deg, var(--p), var(--a)); border-bottom: calc(var(--u) * 2) solid var(--a); }
    .band.back { height: calc(var(--u) * 14); border: 0; }
    .foot { inset: auto 0 0 0; height: calc(var(--u) * 6); background: linear-gradient(90deg, var(--a), var(--p)); }
    .head { left: calc(var(--u) * 11); top: calc(var(--u) * 7); width: calc(var(--u) * 150); height: calc(var(--u) * 22); display: flex; align-items: center; gap: calc(var(--u) * 7); color: #fff; }
    .logo { height: 100%; max-width: calc(var(--u) * 60); object-fit: contain; background: #fff; border-radius: calc(var(--u) * 3); padding: calc(var(--u) * 1); }
    .agency { font-weight: 700; font-size: calc(var(--u) * 8.5); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .title { right: calc(var(--u) * 11); top: calc(var(--u) * 14); max-width: calc(var(--u) * 68); font-weight: 700; font-size: calc(var(--u) * 8); color: #fff; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .photo { left: calc(var(--u) * 11); top: calc(var(--u) * 46); width: calc(var(--u) * 56); height: calc(var(--u) * 70); border-radius: calc(var(--u) * 4); overflow: hidden; border: calc(var(--u) * .8) solid var(--p);
      background: #eef2ff; color: var(--p); font-weight: 700; font-size: calc(var(--u) * 22); display: flex; align-items: center; justify-content: center; }
    .photo img { width: 100%; height: 100%; object-fit: cover; }
    .text { left: calc(var(--u) * 76); right: calc(var(--u) * 11); top: calc(var(--u) * 46); }
    .text.nophoto { left: calc(var(--u) * 11); }
    .name { font-weight: 700; font-size: calc(var(--u) * 11.5); line-height: 1.09; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
    .role { margin-top: calc(var(--u) * 1); font-weight: 700; font-size: calc(var(--u) * 8); color: var(--a); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: calc(var(--u) * 95); }
    dl { margin-top: calc(var(--u) * 3); display: grid; grid-template-columns: calc(var(--u) * 27) calc(var(--u) * 65); align-items: baseline; row-gap: calc(var(--u) * 2); }
    dt { font-weight: 700; font-size: calc(var(--u) * 5.2); color: #64748b; text-transform: uppercase; }
    dd { font-weight: 700; font-size: calc(var(--u) * 7); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .qr { left: calc(var(--u) * 169.65); top: calc(var(--u) * 74); width: calc(var(--u) * 66); height: calc(var(--u) * 66); background: #fff; }
    .qr img { width: 100%; height: 100%; image-rendering: pixelated; }
    .qr span { display: flex; width: 100%; height: 100%; align-items: center; justify-content: center; border: 1px dashed #cbd5e1; font-size: calc(var(--u) * 6.5); color: #94a3b8; }
    .qr.big { left: calc(var(--u) * 6); top: calc(var(--u) * 24); width: calc(var(--u) * 96); height: calc(var(--u) * 96); }
    .scan { left: calc(var(--u) * 6); top: calc(var(--u) * 121); width: calc(var(--u) * 96); text-align: center; font-weight: 700; font-size: calc(var(--u) * 7); color: var(--p); }
    .about { left: calc(var(--u) * 111); right: calc(var(--u) * 11); top: calc(var(--u) * 30); }
    .about .agency { font-size: calc(var(--u) * 9); color: var(--p); }
    .note { margin-top: calc(var(--u) * 3); font-size: calc(var(--u) * 6.6); line-height: 1.27; display: -webkit-box; -webkit-line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
    .number { right: calc(var(--u) * 11); bottom: calc(var(--u) * 7); font-size: calc(var(--u) * 6); color: #64748b; }

    .modern .band:not(.back) { inset: 0 auto 0 0; width: calc(var(--u) * 80); height: 100%; border: 0; background: linear-gradient(150deg, var(--p), var(--a)); }
    .modern .foot, .minimal .foot { display: none; }
    .modern .head { left: calc(var(--u) * 90); top: calc(var(--u) * 10); width: calc(var(--u) * 141); color: var(--p); }
    .modern .title { left: 0; right: auto; width: calc(var(--u) * 80); max-width: none; top: calc(var(--u) * 13); text-align: center; }
    .modern .photo { left: calc(var(--u) * 12); top: calc(var(--u) * 34); border-color: #fff; }
    .modern .text { left: calc(var(--u) * 90); top: calc(var(--u) * 42); }
    .modern dl { grid-template-columns: calc(var(--u) * 27) calc(var(--u) * 50); }

    .minimal .band { height: calc(var(--u) * 3); background: var(--a); border: 0; }
    .minimal .head { top: calc(var(--u) * 10); color: var(--p); }
    .minimal .title { color: var(--a); top: calc(var(--u) * 15); font-size: calc(var(--u) * 7.5); }
  `,
})
export class IdCard {
  readonly card = input.required<IdCardView>();
  readonly side = input<'front' | 'back'>('front');
  readonly initials = computed(() => initialsOf(this.card().holderName));
  readonly label = computed(() => `ID card of ${this.card().holderName}, ${this.side()}`);
  readonly defaultText =
    'This card is the property of the agency named above. If found, please return it to the agency. Scan the code with a phone camera to check that it is valid.';
}
