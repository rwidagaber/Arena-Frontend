import { Component, inject, input, output, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { catchError, of } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MemberService } from '../../../core/services/member.service';
import type { MemberProfile as MemberProfileModel, UpdateProfileDto } from '../../../core/models/member';

@Component({
  selector: 'app-account-edit-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './account-edit-modal.html',
  styleUrl: './account-edit-modal.css',
})
export class AccountEditModal implements OnInit {
  private memberService = inject(MemberService);
  private translate = inject(TranslateService);

  readonly profile = input.required<MemberProfileModel>();
  readonly closed = output<void>();
  readonly profileUpdated = output<MemberProfileModel>();

  saving = signal(false);
  error = signal<string | null>(null);
  firstName = signal('');
  lastName = signal('');
  phone = signal('');
  gender = signal('');
  image = signal<string | null>(null);

  valid = computed(() => !!this.firstName().trim() && !!this.lastName().trim());

  ngOnInit(): void {
    const p = this.profile();
    this.firstName.set(p.firstName || '');
    this.lastName.set(p.lastName || '');
    this.phone.set(p.phoneNumber || '');
    this.gender.set(p.gender || '');
    this.image.set(p.profileImage ?? null);
    this.error.set(null);
  }

  /** Keep dialog focus inside the modal (Tab / Shift+Tab cycle). */
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const modal = event.currentTarget as HTMLElement;
    const focusable = Array.from(
      modal.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(el => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  close(): void {
    if (this.saving()) return;
    this.closed.emit();
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { this.error.set('Please choose an image file.'); return; }
    if (file.size > 2 * 1024 * 1024) { this.error.set('Image is too large (max 2MB).'); return; }
    const reader = new FileReader();
    reader.onload = () => { this.image.set(reader.result as string); this.error.set(null); };
    reader.readAsDataURL(file);
  }

  removeImage(): void { this.image.set(null); }

  save(): void {
    const p = this.profile();
    if (this.saving() || !this.valid()) return;
    const dto: UpdateProfileDto = {
      firstName: this.firstName().trim(),
      lastName: this.lastName().trim(),
      phoneNumber: this.phone().trim() || undefined,
      gender: this.gender() || undefined,
      profileImage: this.image() ?? undefined,
    };
    this.saving.set(true);
    this.error.set(null);
    this.memberService.updateProfile(dto).subscribe({
      next: () => {
        // The PUT response isn't normalized the way getProfile() is, so re-fetch
        // the canonical shape; fall back to a local merge only if that fails.
        this.memberService.getProfile().pipe(catchError(() => of(null))).subscribe(prof => {
          this.saving.set(false);
          this.closed.emit();
          if (prof) {
            this.profileUpdated.emit(prof);
          } else {
            this.profileUpdated.emit({
              ...p,
              firstName: dto.firstName ?? p.firstName,
              lastName: dto.lastName ?? p.lastName,
              phoneNumber: dto.phoneNumber ?? p.phoneNumber,
              gender: dto.gender ?? p.gender,
              profileImage: dto.profileImage ?? p.profileImage,
            });
          }
        });
      },
      error: (err) => {
        this.saving.set(false);
        const e = err?.error;
        const msg = Array.isArray(e) ? e.join(', ') : typeof e === 'string' ? e : e?.message ?? e?.title ?? err?.message;
        this.error.set(msg || this.translate.instant('memberProfile.dash.saveFailed'));
      },
    });
  }
}
