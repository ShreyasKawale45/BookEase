import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { Icon } from '../../../shared/ui/icon';

/** Chips + text input for tags (Enter or comma adds; Backspace on empty removes the last). */
@Component({
  selector: 'be-tag-input',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="input flex !h-auto min-h-11 flex-wrap items-center gap-1.5 !py-1.5" (click)="box.focus()">
      @for (t of tags(); track t) {
        <span class="inline-flex items-center gap-1 rounded-full bg-primary/12 py-0.5 pr-1 pl-2.5 text-xs font-semibold text-primary-ink">
          {{ t }}
          <button type="button" class="grid size-5 place-items-center rounded-full hover:bg-primary/20" (click)="remove(t)" [attr.aria-label]="'Remove tag ' + t">
            <be-icon name="x" [size]="12" />
          </button>
        </span>
      }
      <input
        #box
        class="min-w-[120px] flex-1 bg-transparent text-sm outline-none"
        [value]="draft()"
        (input)="draft.set(box.value)"
        (keydown)="onKey($event, box)"
        (blur)="commit(box)"
        placeholder="Add a tag"
        aria-label="Add a tag"
        list="tag-suggestions"
      />
      <datalist id="tag-suggestions">
        @for (s of remaining(); track s) {
          <option [value]="s"></option>
        }
      </datalist>
    </div>
  `,
})
export class TagInput {
  readonly tags = input<string[]>([]);
  readonly suggestions = input<string[]>([]);
  readonly tagsChange = output<string[]>();
  protected readonly draft = signal('');
  protected readonly remaining = computed(() => this.suggestions().filter((s) => !this.tags().includes(s)));

  protected onKey(e: KeyboardEvent, box: HTMLInputElement): void {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      this.commit(box);
    } else if (e.key === 'Backspace' && !box.value && this.tags().length) {
      this.tagsChange.emit(this.tags().slice(0, -1));
    }
  }

  protected commit(box: HTMLInputElement): void {
    const tag = normaliseTag(box.value);
    box.value = '';
    this.draft.set('');
    if (tag && !this.tags().includes(tag)) this.tagsChange.emit([...this.tags(), tag]);
  }

  protected remove(tag: string): void {
    this.tagsChange.emit(this.tags().filter((t) => t !== tag));
  }
}

export function normaliseTag(raw: string): string {
  return raw.replace(/,/g, ' ').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 30);
}
