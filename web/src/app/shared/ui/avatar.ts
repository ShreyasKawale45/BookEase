import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HEX_COLOR, readableOn } from '../../core/theme/color';

/** Initials avatar (or photo) tinted with the staff colour. */
@Component({
  selector: 'be-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `
    @if (photoUrl()) {
      <img
        [src]="photoUrl()"
        [alt]="name()"
        class="rounded-full object-cover ring-2 ring-surface-alt"
        [style.width.px]="size()"
        [style.height.px]="size()"
      />
    } @else {
      <span
        class="grid place-items-center rounded-full font-semibold ring-2 ring-surface-alt"
        [style.width.px]="size()"
        [style.height.px]="size()"
        [style.background]="color() || 'var(--primary)'"
        [style.color]="textColor()"
        [style.font-size.px]="size() * 0.38"
        [attr.title]="name()"
        >{{ initials() }}</span
      >
    }
  `,
})
export class Avatar {
  readonly name = input('');
  readonly color = input<string | null>(null);
  readonly photoUrl = input<string | null>(null);
  readonly size = input(40);

  protected readonly initials = computed(() => initialsOf(this.name()));
  /** White or near-black initials, whichever reads on the staff colour (amber, lime and cyan need dark text). */
  protected readonly textColor = computed(() => avatarTextColor(this.color()));
}

export function avatarTextColor(color: string | null | undefined): string {
  return color && HEX_COLOR.test(color) ? readableOn(color, ['#FFFFFF', '#0B0F14']) : 'var(--primary-fg)';
}

export function initialsOf(name: string): string {
  const parts = name
    .replace(/^(dr|mr|mrs|ms)\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
