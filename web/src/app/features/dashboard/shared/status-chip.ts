import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BookingStatus } from '../../../core/api/models';
import { STATUS_LABELS, STATUS_TONES } from '../../../core/util/booking-status';
import { Chip } from '../../../shared/ui/card';

@Component({
  selector: 'be-status-chip',
  imports: [Chip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<be-chip [tone]="tone()">{{ label() }}</be-chip>`,
})
export class StatusChip {
  readonly status = input.required<BookingStatus>();
  protected readonly tone = computed(() => STATUS_TONES[this.status()]);
  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
}
