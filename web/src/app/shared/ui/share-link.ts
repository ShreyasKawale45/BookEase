import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ToastService } from '../../core/toast/toast.service';
import { Button } from './button';
import { Icon } from './icon';
import { QrCode } from './qr-code';

/** "Share your booking link" card: link, copy, WhatsApp share, open, QR code. */
@Component({
  selector: 'be-share-link',
  imports: [Button, Icon, QrCode],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-col gap-5 sm:flex-row sm:items-center">
      <div class="min-w-0 flex-1">
        <p class="eyebrow mb-2">{{ eyebrow() }}</p>
        <h3 class="font-display text-lg font-bold text-text">{{ title() }}</h3>
        <p class="mt-1 text-sm text-muted">{{ message() }}</p>
        <div class="mt-4 flex items-center gap-2 rounded-theme-sm border border-border bg-surface px-3 py-2.5">
          <be-icon name="link" [size]="16" class="text-primary-ink" />
          <span class="min-w-0 flex-1 truncate text-sm font-medium text-text" [title]="url()">{{ displayUrl() }}</span>
          <button type="button" beBtn variant="secondary" size="sm" (click)="copy()">
            <be-icon [name]="copied() ? 'check' : 'copy'" [size]="16" />
            {{ copied() ? 'Copied' : 'Copy' }}
          </button>
        </div>
        <div class="mt-3 flex flex-wrap gap-2">
          <a beBtn variant="outline" size="sm" [href]="whatsappHref()" target="_blank" rel="noopener">
            <be-icon name="message-circle" [size]="16" /> Share on WhatsApp
          </a>
          <a beBtn variant="ghost" size="sm" [href]="url()" target="_blank" rel="noopener">
            <be-icon name="external-link" [size]="16" /> Open page
          </a>
        </div>
      </div>
      @if (showQr()) {
        <div class="flex shrink-0 flex-col items-center gap-1.5 self-center">
          <be-qr-code [value]="url()" [size]="132" />
          <span class="text-[11px] font-medium text-muted">Scan to book</span>
        </div>
      }
    </div>
  `,
})
export class ShareLink {
  private readonly toast = inject(ToastService);

  readonly url = input.required<string>();
  readonly businessName = input('');
  readonly eyebrow = input('Booking link');
  readonly title = input('Share your booking link');
  readonly message = input('Put it in your Instagram bio, Google profile and WhatsApp status.');
  readonly showQr = input(true);

  protected readonly copied = signal(false);
  protected readonly displayUrl = computed(() => this.url().replace(/^https?:\/\//, ''));
  protected readonly whatsappHref = computed(() => {
    const text = `Book your appointment${this.businessName() ? ' at ' + this.businessName() : ''}: ${this.url()}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  });

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.url());
      this.copied.set(true);
      this.toast.success('Link copied');
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.toast.error('Could not copy — select the link and copy it manually.');
    }
  }
}
