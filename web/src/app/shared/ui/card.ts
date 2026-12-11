import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Themed surface card. `padded=false` for lists that manage their own padding. */
@Component({
  selector: 'be-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'card block',
    '[class.p-5]': 'padded()',
    '[class.sm:p-6]': 'padded()',
    '[class.overflow-hidden]': '!padded()',
  },
  template: `<ng-content />`,
})
export class Card {
  readonly padded = input(true);
}

export type ChipTone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';

const TONES: Record<ChipTone, string> = {
  neutral: 'bg-muted/12 text-muted',
  primary: 'bg-primary/12 text-primary-ink',
  accent: 'bg-accent/20 text-text',
  success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  warning: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  danger: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
};

/** Small status/label pill. */
@Component({
  selector: 'be-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': '"inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-5 whitespace-nowrap " + tones[tone()]',
  },
  template: `<ng-content />`,
})
export class Chip {
  readonly tone = input<ChipTone>('neutral');
  protected readonly tones = TONES;
}
