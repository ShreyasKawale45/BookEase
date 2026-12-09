import { ChangeDetectionStrategy, Component, effect, input, signal } from '@angular/core';
import QRCode from 'qrcode';

/** Renders `value` as a QR code image (generated locally, no external service). */
@Component({
  selector: 'be-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block' },
  template: `
    @if (dataUrl()) {
      <img [src]="dataUrl()" [alt]="'QR code for ' + value()" [width]="size()" [height]="size()" class="rounded-xl bg-white p-2" />
    } @else {
      <div class="animate-pulse rounded-xl bg-muted/15" [style.width.px]="size()" [style.height.px]="size()"></div>
    }
  `,
})
export class QrCode {
  readonly value = input.required<string>();
  readonly size = input(160);
  readonly color = input('#0F172A');

  protected readonly dataUrl = signal<string | null>(null);

  constructor() {
    effect(() => {
      const value = this.value();
      const width = this.size() * 2;
      const dark = this.color();
      if (!value) return;
      QRCode.toDataURL(value, { margin: 1, width, errorCorrectionLevel: 'M', color: { dark, light: '#FFFFFF' } })
        .then((url) => this.dataUrl.set(url))
        .catch(() => this.dataUrl.set(null));
    });
  }
}
