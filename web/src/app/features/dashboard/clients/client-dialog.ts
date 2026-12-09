import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ClientsApi } from '../../../core/api/api';
import { ClientProfileDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { Button } from '../../../shared/ui/button';
import { DrawerShell } from '../../../shared/ui/dialog';
import { Field } from '../../../shared/ui/field';
import { TagInput } from './tag-input';

export interface ClientDialogData {
  client: ClientProfileDto | null;
  knownTags: string[];
}

/** Create / edit a client's contact details, tags and notes. Closes with the saved profile. */
@Component({
  selector: 'be-client-dialog',
  imports: [ReactiveFormsModule, Button, DrawerShell, Field, TagInput, VocabPipe],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <be-drawer-shell
      [title]="data.client ? 'Edit ' + ('client' | vocab: 'singular' : 'lower') : 'New ' + ('client' | vocab: 'singular' : 'lower')"
      [eyebrow]="'client' | vocab: 'plural'"
      (closed)="ref.close()"
    >
      @if (error()) {
        <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
      }
      <form id="client-form" class="grid gap-5" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <be-field label="Name" for="cl-name" [control]="form.controls.name">
          <input id="cl-name" class="input" formControlName="name" autocomplete="off" />
        </be-field>
        <div class="grid gap-4 sm:grid-cols-2">
          <be-field label="Phone" for="cl-phone" [control]="form.controls.phone" [messages]="{ pattern: 'Enter a valid phone number' }">
            <input id="cl-phone" type="tel" class="input" formControlName="phone" placeholder="+91 98200 12345" autocomplete="off" />
          </be-field>
          <be-field label="Email" for="cl-email" [optional]="true" [control]="form.controls.email">
            <input id="cl-email" type="email" class="input" formControlName="email" autocomplete="off" />
          </be-field>
        </div>
        <div>
          <span class="label">Tags</span>
          <be-tag-input [tags]="tags()" [suggestions]="data.knownTags" (tagsChange)="tags.set($event)" />
        </div>
        <be-field label="Notes" for="cl-notes" [optional]="true" [control]="form.controls.notes">
          <textarea id="cl-notes" class="input" rows="4" formControlName="notes" placeholder="Preferences, allergies, anything the team should know"></textarea>
        </be-field>
      </form>
      <ng-container footer>
        <button type="button" beBtn variant="ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" form="client-form" beBtn [loading]="saving()">{{ data.client ? 'Save changes' : 'Add ' + ('client' | vocab: 'singular' : 'lower') }}</button>
      </ng-container>
    </be-drawer-shell>
  `,
})
export class ClientDialog {
  protected readonly data = inject<ClientDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ClientProfileDto>>(DialogRef);
  private readonly api = inject(ClientsApi);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly tags = signal<string[]>(this.data.client?.tags ?? []);

  protected readonly form = this.fb.group({
    name: [this.data.client?.name ?? '', [Validators.required, Validators.maxLength(100)]],
    phone: [this.data.client?.phone ?? '', [Validators.required, Validators.pattern(/^\+?[0-9][0-9 \-]{6,18}$/)]],
    email: [this.data.client?.email ?? '', [Validators.email, Validators.maxLength(256)]],
    notes: [this.data.client?.notes ?? '', [Validators.maxLength(2000)]],
  });

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const body = {
      name: v.name.trim(),
      phone: v.phone.trim(),
      email: v.email.trim() || null,
      notes: v.notes.trim() || null,
      tags: this.tags(),
      customFields: this.data.client?.customFields ?? null,
    };
    this.saving.set(true);
    this.error.set(null);
    const req = this.data.client ? this.api.update(this.data.client.id, body) : this.api.create(body);
    req.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err) => {
        const p = parseProblem(err);
        const unmatched = applyFieldErrors(this.form, p.fieldErrors);
        if (p.code === 'duplicate_phone') this.form.controls.phone.setErrors({ server: p.detail ?? 'This phone number is already used' });
        this.error.set(p.code === 'duplicate_phone' ? null : (unmatched[0] ?? (Object.keys(p.fieldErrors).length ? null : problemMessage(p))));
        this.saving.set(false);
      },
    });
  }
}
