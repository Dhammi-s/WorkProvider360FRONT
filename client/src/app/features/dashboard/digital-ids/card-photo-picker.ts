/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { Component, output, signal } from '@angular/core';
import { ImageCroppedEvent, ImageCropperComponent } from 'ngx-image-cropper';

/** Pick a JPEG / PNG and crop it to the photo area of the card (4 : 5). Emits a JPEG data URI, or null when cleared. */
@Component({
  selector: 'app-card-photo-picker',
  imports: [ImageCropperComponent],
  template: `
    <div class="flex flex-wrap items-center gap-2">
      <label class="wp-btn-ghost cursor-pointer !px-4 !py-2">
        Choose photo…
        <input type="file" accept="image/png,image/jpeg" class="sr-only" (change)="onFile($event)" />
      </label>
      @if (file()) { <button type="button" class="text-sm font-semibold text-slate-500 hover:text-slate-700" (click)="clear()">Remove</button> }
    </div>
    @if (error()) { <p class="mt-2 text-sm text-red-600">{{ error() }}</p> }
    @if (file()) {
      <div class="mt-3 max-w-xs overflow-hidden rounded-xl border border-slate-200">
        <image-cropper [imageChangedEvent]="file()" [maintainAspectRatio]="true" [aspectRatio]="4 / 5" [resizeToWidth]="480" [onlyScaleDown]="true"
          format="jpeg" [imageQuality]="88" output="base64" (imageCropped)="onCropped($event)" (loadImageFailed)="onFailed()" />
      </div>
    }
  `,
})
export class CardPhotoPicker {
  readonly photo = output<string | null>();
  readonly file = signal<Event | null>(null);
  readonly error = signal('');

  onFile(event: Event): void {
    this.error.set('');
    const f = (event.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type)) return this.fail('Choose a JPEG or PNG picture.');
    if (f.size > 10 * 1024 * 1024) return this.fail('The picture is larger than 10 MB.');
    this.file.set(event);
  }

  onCropped(event: ImageCroppedEvent): void {
    this.photo.emit(event.base64 ?? null);
  }

  onFailed(): void {
    this.fail('This picture could not be opened.');
  }

  clear(): void {
    this.file.set(null);
    this.photo.emit(null);
  }

  private fail(message: string): void {
    this.clear();
    this.error.set(message);
  }
}
