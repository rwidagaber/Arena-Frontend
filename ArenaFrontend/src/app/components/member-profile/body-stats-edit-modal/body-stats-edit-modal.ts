import { Component, inject, input, output, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { catchError, of, forkJoin, switchMap } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MemberService } from '../../../core/services/member.service';
import { ProgressReportService, ProgressSummaryDto, CreateProgressLogDto } from '../../../core/services/progress-report.service';
import type { MemberProfile as MemberProfileModel, UpdateProfileDto } from '../../../core/models/member';

@Component({
  selector: 'app-body-stats-edit-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './body-stats-edit-modal.html',
})
export class BodyStatsEditModal implements OnInit {
  private memberService = inject(MemberService);
  private progressService = inject(ProgressReportService);
  private translate = inject(TranslateService);

  readonly profile = input.required<MemberProfileModel>();
  readonly currentBodyFat = input.required<number | null>();
  readonly currentMuscleMass = input.required<number | null>();

  readonly closed = output<void>();
  readonly saved = output<{ profile: MemberProfileModel; progress: ProgressSummaryDto | null }>();

  // Fitness goal options (values match the backend MemberProfile.Goal)
  readonly goalOptions = [
    { value: 'WeightLoss', labelKey: 'memberProfile.dash.goalWeightLoss' },
    { value: 'MuscleGain', labelKey: 'memberProfile.dash.goalMuscleGain' },
    { value: 'Endurance', labelKey: 'memberProfile.dash.goalEndurance' },
    { value: 'GeneralFitness', labelKey: 'memberProfile.dash.goalGeneralFitness' },
  ];

  editWeight = signal<number | null>(null);
  editHeight = signal<number | null>(null);
  editGoal = signal('');
  editTargetWeight = signal<number | null>(null);
  editBodyFat = signal<number | null>(null);
  editMuscle = signal<number | null>(null);
  savingEdit = signal(false);
  editError = signal<string | null>(null);

  ngOnInit(): void {
    const p = this.profile();
    this.editWeight.set(p.weight ?? null);
    this.editHeight.set(p.height ?? null);
    this.editGoal.set(p.goal || '');
    this.editTargetWeight.set(p.targetWeight ?? null);
    this.editBodyFat.set(this.currentBodyFat());
    this.editMuscle.set(this.currentMuscleMass());
    this.editError.set(null);
    // Move focus into the dialog once it renders (a11y: focus management).
    setTimeout(() => {
      document.querySelector<HTMLElement>('.edit-modal input, .edit-modal select')?.focus();
    });
  }

  /** Per-field validation for the edit form (translation keys). */
  editFieldErrors = computed<Record<string, string>>(() => {
    const e: Record<string, string> = {};
    const positive = (v: number | null) => v != null && v <= 0;
    const p = this.profile();
    if (!p.firstName?.trim()) e['firstName'] = 'memberProfile.dash.valRequired';
    if (!p.lastName?.trim()) e['lastName'] = 'memberProfile.dash.valRequired';
    if (positive(this.editWeight())) e['weight'] = 'memberProfile.dash.valPositive';
    if (positive(this.editHeight())) e['height'] = 'memberProfile.dash.valPositive';
    if (positive(this.editTargetWeight())) e['targetWeight'] = 'memberProfile.dash.valPositive';
    if (positive(this.editMuscle())) e['muscle'] = 'memberProfile.dash.valPositive';
    const bf = this.editBodyFat();
    if (bf != null && (bf <= 0 || bf > 100)) e['bodyFat'] = 'memberProfile.dash.valPercent';
    return e;
  });

  editValid = computed(() => Object.keys(this.editFieldErrors()).length === 0);

  parseEditNum(v: string): number | null {
    const t = (v ?? '').trim();
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  /** Keep dialog focus inside the modal (Tab / Shift+Tab cycle). */
  onEditKeydown(event: KeyboardEvent): void {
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

  closeEdit(): void {
    if (this.savingEdit()) return;
    this.closed.emit();
  }

  saveEdit(): void {
    const p = this.profile();
    if (this.savingEdit() || !this.editValid()) return;

    const dto: UpdateProfileDto = {
      firstName: p.firstName,
      lastName: p.lastName,
      phoneNumber: p.phoneNumber || undefined,
      weight: this.editWeight() ?? undefined,
      height: this.editHeight() ?? undefined,
      gender: p.gender || undefined,
      profileImage: p.profileImage ?? undefined,
      goal: this.editGoal() || undefined,
      targetWeight: this.editTargetWeight() ?? undefined,
    };

    // Body-composition fields (weight/body fat/muscle) live in the progress log.
    // If any changed, append a new measurement so the dashboard AND the
    // Progress Report page stay in sync with the database.
    const newWeight = this.editWeight();
    const newBodyFat = this.editBodyFat();
    const newMuscle = this.editMuscle();
    const bodyCompChanged =
      (newWeight != null && newWeight !== (p.weight ?? null)) ||
      newBodyFat !== this.currentBodyFat() ||
      newMuscle !== this.currentMuscleMass();
    const logWeight = newWeight ?? p.weight ?? null;
    const progressDto: CreateProgressLogDto | null =
      bodyCompChanged && logWeight != null
        ? { weight: logWeight, bodyFat: newBodyFat, muscleMass: newMuscle }
        : null;

    this.savingEdit.set(true);
    this.editError.set(null);

    // 1) Persist profile fields, then 2) optionally append a progress log.
    this.memberService.updateProfile(dto).pipe(
      switchMap(() => progressDto ? this.progressService.createProgressEntry(progressDto) : of(null))
    ).subscribe({
      next: () => {
        // Re-fetch the canonical profile + progress so derived fields stay accurate
        forkJoin({
          profile: this.memberService.getProfile().pipe(catchError(() => of(null))),
          progress: this.progressService.getProgress().pipe(catchError(() => of(null as ProgressSummaryDto | null))),
        }).subscribe(result => {
          let finalProfile: MemberProfileModel;
          if (result.profile) {
            // The canonical /profile read-back can omit fields (they're gated
            // server-side), which would wipe values we just saved. Keep the
            // freshly-saved data whenever the read-back returns null for it.
            const fresh = result.profile;
            finalProfile = {
              ...fresh,
              goal: fresh.goal ?? dto.goal ?? p.goal,
              targetWeight: fresh.targetWeight ?? dto.targetWeight ?? p.targetWeight,
              weight: fresh.weight ?? dto.weight ?? p.weight,
              height: fresh.height ?? dto.height ?? p.height,
              gender: fresh.gender ?? dto.gender ?? p.gender,
              phoneNumber: fresh.phoneNumber ?? dto.phoneNumber ?? p.phoneNumber,
              profileImage: fresh.profileImage ?? dto.profileImage ?? p.profileImage,
            };
          } else {
            // Refresh failed — apply what we sent
            finalProfile = {
              ...p,
              firstName: dto.firstName ?? p.firstName,
              lastName: dto.lastName ?? p.lastName,
              phoneNumber: dto.phoneNumber ?? p.phoneNumber,
              weight: dto.weight ?? p.weight,
              height: dto.height ?? p.height,
              gender: dto.gender ?? p.gender,
              profileImage: dto.profileImage ?? p.profileImage,
              goal: dto.goal ?? p.goal,
              targetWeight: dto.targetWeight ?? p.targetWeight,
            };
          }
          this.savingEdit.set(false);
          this.saved.emit({ profile: finalProfile, progress: result.progress });
        });
      },
      error: (err) => {
        this.savingEdit.set(false);
        const e = err?.error;
        const msg = Array.isArray(e) ? e.join(', ')
          : typeof e === 'string' ? e
          : e?.message ?? e?.title ?? err?.message;
        // Surface the real backend reason (e.g. validation / DB errors) instead of a generic message
        console.error('Profile save failed:', err?.status, e);
        this.editError.set(msg || this.translate.instant('memberProfile.dash.saveFailed'));
      },
    });
  }
}
