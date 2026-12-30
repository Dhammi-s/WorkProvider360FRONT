/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Care operations (ADR-0016)
   ============================================================================= */

import { HttpResponse } from '@angular/common/http';
import { ApiError } from '../../core/models/api-response.model';
import { saveFileResponse } from '../../core/services/billing-http';

/** The content of a file as base64, without the "data:…;base64," start. */
export function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

/** Types that are safe to show in a browser tab; anything else is only downloaded. */
const VIEWABLE = ['application/pdf', 'image/jpeg', 'image/png'];

/** Opens a PDF / JPG / PNG answer in a new tab; downloads it when that is not possible. */
export function viewFileResponse(res: HttpResponse<Blob>, fileName: string): void {
  const blob = res.body;
  if (!blob) return;
  if (VIEWABLE.includes(blob.type.split(';')[0].trim().toLowerCase())) {
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (win) return;
  }
  saveFileResponse(res, fileName);
}

/** The API's message of a failed file request (its JSON answer arrives as a blob). */
export async function fileErrorMessage(err: unknown, fallback: string): Promise<string> {
  const e = err as ApiError | null;
  try {
    const body = JSON.parse((await e?.apiBlob?.text()) ?? '') as { message?: string | null; errors?: unknown };
    const errors = Array.isArray(body.errors) ? body.errors.filter((x) => typeof x === 'string') : [];
    const text = errors.length ? errors.join(' ') : body.message;
    if (text) return text;
  } catch {
    // Not a JSON answer.
  }
  return e?.status === 0 && e.message ? e.message : fallback;
}
