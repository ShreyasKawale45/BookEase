import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { SettingsApi } from '../../../core/api/api';
import { HoursRangeDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { validateRanges } from '../../../core/util/hours';
import { Button } from '../../../shared/ui/button';
import { HoursEditor } from '../../../shared/ui/hours-editor';

@Component({
  selector: 'be-hours-settings',
  imports: [Button, HoursEditor, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <div class="card h-96 animate-pulse"></div>
    } @else {
      <p class="mb-4 text-sm text-muted">
        Default opening hours for your business. {{ 'client' | vocab: 'plural' }} can only book when the business and the
        {{ 'staff' | vocab: 'singular' : 'lower' }} are both available.
      </p>
      <be-hours-editor [(ranges)]="ranges" [multi]="true" />

      <div class="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <label class="flex cursor-pointer items-center gap-3 text-sm text-text">
          <input type="checkbox" class="size-5 accent-[var(--primary)]" [checked]="applyToAll()" (change)="applyToAll.set($any($event.target).checked)" />
          Also apply to all {{ 'staff' | vocab: 'plural' : 'lower' }} (replaces their current hours)
        </label>
        <button type="button" beBtn [loading]="saving()" [disabled]="!valid()" (click)="save()">Save hours</button>
      </div>
    }
  `,
})
export class HoursSettings implements OnInit {
  private readonly api = inject(SettingsApi);
  private readonly toast = inject(ToastService);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly ranges = signal<HoursRangeDto[]>([]);
  protected readonly applyToAll = signal(false);
  protected readonly valid = computed(() => validateRanges(this.ranges()).size === 0);

  ngOnInit(): void {
    this.api.getHours().subscribe({
      next: (r) => {
        this.ranges.set(r);
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        this.loading.set(false);
      },
    });
  }

  save(): void {
    if (!this.valid() || this.saving()) return;
    this.saving.set(true);
    this.api.setHours({ ranges: this.ranges(), applyToAllStaff: this.applyToAll() }).subscribe({
      next: (r) => {
        this.ranges.set(r);
        this.saving.set(false);
        this.toast.success(this.applyToAll() ? 'Hours saved and applied to the team' : 'Opening hours saved');
        this.applyToAll.set(false);
      },
      error: (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        this.saving.set(false);
      },
    });
  }
}
