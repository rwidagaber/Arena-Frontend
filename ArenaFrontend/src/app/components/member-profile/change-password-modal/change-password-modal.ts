import { Component, inject, signal, computed, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth';

@Component({
  selector: 'app-change-password-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './change-password-modal.html',
  styleUrl: './change-password-modal.css',
})
export class ChangePasswordModal {
  private auth = inject(AuthService);
  private translate = inject(TranslateService);

  readonly closed = output<void>();

  currentPassword = signal('');
  newPassword = signal('');
  confirmPassword = signal('');
  saving = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  valid = computed(() =>
    !!this.currentPassword() && !!this.newPassword() && !!this.confirmPassword() &&
    this.newPassword().length >= 8
  );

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

  save(): void {
    if (this.saving() || !this.valid()) return;
    if (this.newPassword() !== this.confirmPassword()) {
      this.error.set(this.translate.instant('auth.validation.passwordMismatch'));
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);
    this.auth.changePassword({
      oldPassword: this.currentPassword(),
      newPassword: this.newPassword(),
      confirmNewPassword: this.confirmPassword(),
    }).subscribe({
      next: () => {
        this.success.set(this.translate.instant('settings.passwordChanged'));
        this.saving.set(false);
        this.currentPassword.set('');
        this.newPassword.set('');
        this.confirmPassword.set('');
        setTimeout(() => this.close(), 2000);
      },
      error: (err) => {
        this.error.set(err.message || 'Something went wrong');
        this.saving.set(false);
      },
    });
  }
}
