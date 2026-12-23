import { Component, inject, signal, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth';

@Component({
  selector: 'app-delete-account-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './delete-account-modal.html',
  styleUrl: './delete-account-modal.css',
})
export class DeleteAccountModal {
  private auth = inject(AuthService);
  private router = inject(Router);

  readonly closed = output<void>();

  password = signal('');
  deleting = signal(false);
  error = signal<string | null>(null);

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
    if (this.deleting()) return;
    this.closed.emit();
  }

  confirm(): void {
    if (this.deleting() || !this.password()) return;
    this.deleting.set(true);
    this.error.set(null);
    this.auth.deleteAccount({ password: this.password() }).subscribe({
      next: () => {
        this.auth.clearSession();
        this.router.navigate(['/']);
      },
      error: (err) => {
        this.error.set(err.message || 'Something went wrong');
        this.deleting.set(false);
      },
    });
  }
}
