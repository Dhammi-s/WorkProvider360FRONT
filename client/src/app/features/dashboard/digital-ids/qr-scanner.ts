/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Digital ID cards + QR verification (ADR-0013)
   ============================================================================= */

import { Component, ElementRef, OnDestroy, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PublicProfile, parseCardUrl } from '../../../core/models/digital-id.model';
import { DigitalIdService } from '../../../core/services/digital-id.service';
import { PublicProfileResult } from '../../../shared/ui/public-profile-result/public-profile-result';

type Decoder = (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null;
/** Not in the DOM typings yet. */
type TorchTrack = MediaTrackCapabilities & { torch?: boolean };

/** Digital ID Cards ▸ QR scanner: camera, picture or link → the card's public profile. */
@Component({
  selector: 'app-qr-scanner',
  imports: [FormsModule, PublicProfileResult],
  templateUrl: './qr-scanner.html',
})
export class QrScanner implements OnDestroy {
  private readonly service = inject(DigitalIdService);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  readonly state = signal<'idle' | 'starting' | 'scanning' | 'result'>('idle');
  readonly cameraError = signal('');
  readonly hint = signal('');
  readonly torchAvailable = signal(false);
  readonly torchOn = signal(false);
  readonly link = signal('');

  readonly checking = signal(false);
  readonly profile = signal<PublicProfile | null>(null);
  readonly error = signal<unknown>(null);

  private readonly stream = signal<MediaStream | null>(null);
  private frame?: ReturnType<typeof setTimeout>;
  private session = 0;
  private decoder: Decoder | null = null;

  constructor() {
    // The <video> exists only while scanning: connect the camera once both are there.
    effect(() => {
      const video = this.video()?.nativeElement;
      const stream = this.stream();
      if (!video || !stream || video.srcObject === stream) return;
      const session = this.session;
      video.srcObject = stream;
      video.play().then(
        () => this.read(session),
        (err: unknown) => session === this.session && this.failed(cameraMessage(err)),
      );
    });
  }

  ngOnDestroy(): void {
    this.stop();
  }

  /** The browser asks for the camera only here, after the user pressed the button. */
  async start(): Promise<void> {
    this.stop();
    const session = this.session;
    this.reset();
    this.state.set('starting');
    if (!navigator.mediaDevices?.getUserMedia) return this.failed('This browser cannot use the camera here. Open the page over https, or use a picture of the card.');
    try {
      await this.loadDecoder();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      if (session !== this.session) return stream.getTracks().forEach((t) => t.stop()); // left the page meanwhile
      const track = stream.getVideoTracks()[0];
      this.torchAvailable.set(!!(track.getCapabilities?.() as TorchTrack | undefined)?.torch);
      track.onended = () => session === this.session && this.failed('The camera stopped. Start it again.');
      this.stream.set(stream);
      this.state.set('scanning');
    } catch (err) {
      if (session === this.session) this.failed(cameraMessage(err));
    }
  }

  private read(session: number): void {
    if (session !== this.session || this.state() !== 'scanning') return;
    const video = this.video()?.nativeElement;
    if (video?.videoWidth) {
      const text = this.decode(video, video.videoWidth, video.videoHeight);
      if (text && this.accept(text)) return;
    }
    this.frame = setTimeout(() => this.read(session), 120);
  }

  /** True when the code is an ID card: the camera stops, so one code is never checked twice. */
  private accept(text: string): boolean {
    const card = parseCardUrl(text);
    if (!card) {
      this.hint.set('This QR code is not a WorkProvider360 ID card.');
      return false;
    }
    this.stop();
    this.state.set('result');
    this.hint.set('');
    this.checking.set(true);
    const session = this.session;
    this.service.verify(card.token, card.host).subscribe({
      next: (p) => session === this.session && (this.profile.set(p), this.checking.set(false)),
      error: (err: unknown) => session === this.session && (this.error.set(err), this.checking.set(false)),
    });
    return true;
  }

  private decode(source: CanvasImageSource, width: number, height: number): string | null {
    const scale = Math.min(1, 900 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return this.decoder!(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data || null;
  }

  private async loadDecoder(): Promise<void> {
    this.decoder ??= (await import('jsqr')).default as Decoder;
  }

  async toggleTorch(): Promise<void> {
    const on = !this.torchOn();
    try {
      await this.stream()?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
      this.torchOn.set(on);
    } catch {
      this.torchAvailable.set(false);
      this.hint.set('The flashlight is not available on this camera.');
    }
  }

  async onPicture(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same picture can be chosen again
    if (!file) return;
    this.cancel();
    try {
      await this.loadDecoder();
      const image = await createImageBitmap(file);
      const text = this.decode(image, image.width, image.height);
      image.close();
      if (!text) this.hint.set('No QR code was found in this picture. Try a sharper picture with only the QR code.');
      else this.accept(text);
    } catch {
      this.hint.set('This picture could not be opened.');
    }
  }

  checkLink(): void {
    const text = this.link();
    this.cancel();
    if (this.accept(text)) this.link.set('');
    else this.hint.set('This is not the link of an ID card. It looks like https://your-agency/public-profile/…');
  }

  cancel(): void {
    this.stop();
    this.reset();
    this.state.set('idle');
  }

  private reset(): void {
    this.cameraError.set('');
    this.hint.set('');
    this.profile.set(null);
    this.error.set(null);
    this.checking.set(false);
  }

  private failed(message: string): void {
    this.stop();
    this.state.set('idle');
    this.cameraError.set(message);
  }

  private stop(): void {
    this.session++;
    clearTimeout(this.frame);
    this.stream()?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream.set(null);
    this.torchOn.set(false);
    this.torchAvailable.set(false);
  }
}

function cameraMessage(err: unknown): string {
  switch ((err as { name?: string } | null)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access is blocked. Allow the camera for this site in your browser settings, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device. Use a picture of the card or paste its link.';
    case 'NotReadableError':
    case 'AbortError':
      return 'The camera is used by another app. Close that app and try again.';
    default:
      return 'The camera could not be started. Try again, or use a picture of the card.';
  }
}
