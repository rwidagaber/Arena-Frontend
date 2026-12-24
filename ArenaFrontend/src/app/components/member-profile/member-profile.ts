import { Component, OnInit, inject, signal, computed, effect, ViewEncapsulation, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, of, forkJoin } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { MemberService } from '../../core/services/member.service';
import { ProgressReportService, AttendanceRecord, ProgressSummaryDto, CreateProgressLogDto } from '../../core/services/progress-report.service';
import { switchMap } from 'rxjs/operators';
import type { GetProfileDto, UserSubscriptionDto } from '../../core/models/auth';
import type { MemberProfile as MemberProfileModel, UpdateProfileDto } from '../../core/models/member';
import { DashboardSidebar, DashboardSection } from './dashboard-sidebar/dashboard-sidebar';
import { MembershipSection } from './membership-section/membership-section';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { QrDisplayComponent } from '../../features/QR/qr-display.component/qr-display.component';
import { ProgressReportComponent } from '../progress-report/progress-report.component';
import { RevealDirective } from '../progress-report/reveal.directive';
import { Nutritionplan } from './nutritionplan/nutritionplan';
import { ThemeService } from '../../core/services/themeservice';
import { TranslationService, type Lang } from '../../core/services/translation.service';
import { WorkoutComponent } from "./workoutplan/workout";
import { WorkoutService } from '../../core/services/workout';
import type { WorkoutPlanDto } from '../../core/models/workout';
import { BookingSection } from './booking-section/booking-section';
import { BookingService } from '../../core/services/booking.service';
import type { BookingDto } from '../../core/models/booking';
import { AccountEditModal } from './account-edit-modal/account-edit-modal';
import { ChangePasswordModal } from './change-password-modal/change-password-modal';
import { DeleteAccountModal } from './delete-account-modal/delete-account-modal';
import { StreakFreezeService, StreakFreezeStatus } from '../../core/services/streak-freeze.service';
import { MemberStatsEngine } from './member-stats.engine';


function mapAuthToProfile(dto: GetProfileDto): MemberProfileModel {
  return {
    id: dto.id,
    memberProfileId: dto.memberProfileId ?? dto.id,
    firstName: dto.firstName,
    lastName: dto.lastName,
    email: dto.email,
    phoneNumber: dto.phoneNumber ?? null,
    preferredLanguage: dto.preferredLanguage,
    isActive: dto.isActive ?? true,
    weight: dto.weight ?? null,
    height: dto.height ?? null,
    bmi: dto.bmi ?? null,
    targetWeight: dto.targetWeight ?? null,
    goal: dto.goal ?? null,
    gender: dto.gender ?? null,
    profileImage: dto.profileImage ?? null,
    birthday: dto.birthday ?? null,
    activeSubscription: dto.activeSubscription ?? null,
  };
}

@Component({
  selector: 'app-member-profile',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [
    CommonModule,
    DashboardSidebar,
    MembershipSection,
    TranslateModule,
    QrDisplayComponent,
    ProgressReportComponent,
    RevealDirective,
    Nutritionplan,
    WorkoutComponent,

    BookingSection,
    AccountEditModal,
    ChangePasswordModal,
    DeleteAccountModal,
],
  templateUrl: './member-profile.html',
  styleUrl: './member-profile.css',
})
export class MemberProfile implements OnInit {
  private auth = inject(AuthService);
  private memberService = inject(MemberService);
  private progressService = inject(ProgressReportService);
  private bookingService = inject(BookingService);
  private workoutSvc = inject(WorkoutService);
  private streakFreezeService = inject(StreakFreezeService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private themeService = inject(ThemeService);
  private i18n = inject(TranslationService);
  private translate = inject(TranslateService);
  private sanitizer = inject(DomSanitizer);

  protected Math = Math;

  private readonly svgIcons: Record<string, string> = {
    fire: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5C7 4 8 6 8 6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5C17 4 16 6 16 6"/><path d="M12 17v3"/><path d="M8 21h8"/><path d="M8 9c0 3.5 2 6 4 6s4-2.5 4-6"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M3 20h18"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    'calendar-check': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="9 16 11 18 15 14"/></svg>',
    rotate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
  };

  getSvgIcon(name: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(this.svgIcons[name] || '');
  }

  profile = signal<MemberProfileModel | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);

  /** First name for greeting interpolations. Falls back to the cached auth
   *  user while the profile request is in flight — never `undefined`, which
   *  ngx-translate would otherwise print literally into the greeting. */
  greetName(): string {
    return this.profile()?.firstName || this.auth.displayName || '';
  }

  activeSection = signal<DashboardSection>('profile');
  showSubscriptionModal = signal(false);

  attendances = signal<AttendanceRecord[]>([]);
  progressSummary = signal<ProgressSummaryDto | null>(null);
  // Secondary (attendance/progress-derived) data loads after the profile; the
  // shell renders on `loading`, the streak/achievements wait on `statsLoading`.
  statsLoading = signal(true);

  /** Active workout plan — source for the "Working Weights" board. */
  workoutPlan = signal<WorkoutPlanDto | null>(null);
  loadingWorkoutPlan = signal(false);

  /** Member bookings (used to surface the next upcoming session on the dashboard). */
  bookings = signal<BookingDto[]>([]);
  loadingBookings = signal(false);

  // ── Rest-day freeze (weekly allowance scales with training volume, backend-tracked) ──
  private streakFreezeStatus = signal<StreakFreezeStatus | null>(null);
  private loadStreakFreezeStatus(): void {
    this.streakFreezeService.getStatus().pipe(
      catchError(() => of(null))
    ).subscribe(status => this.streakFreezeStatus.set(status));
  }
  useFreeze(): void {
    if (!this.freezeAvailable() || this.frozenToday()) return;
    this.streakFreezeService.useFreeze().pipe(
      catchError(() => of(null))
    ).subscribe(status => {
      if (status) this.streakFreezeStatus.set(status);
    });
  }

  // ── Weekly commitment goal (persisted target, 1–7 sessions/week) ──
  private readonly weeklyTargetKey = 'arena_weekly_target';
  weeklyTarget = signal<number>(this.loadWeeklyTarget());
  private loadWeeklyTarget(): number {
    try { const v = Number(localStorage.getItem(this.weeklyTargetKey)); return v >= 1 && v <= 7 ? v : 3; }
    catch { return 3; }
  }
  setWeeklyTarget(n: number): void {
    const v = Math.min(7, Math.max(1, Math.round(n)));
    this.weeklyTarget.set(v);
    try { localStorage.setItem(this.weeklyTargetKey, String(v)); } catch { /* ignore */ }
  }

  /** All client-derived dashboard stats (streaks, insights, booking/freeze math,
   *  achievements) - see member-stats.engine.ts. Constructed once the raw data
   *  signals above exist; every property below is a direct re-export of one of
   *  its computed signals, so the template keeps calling e.g. `currentStreak()`
   *  exactly as before. */
  private statsEngine = new MemberStatsEngine({
    profile: this.profile,
    attendances: this.attendances,
    progressSummary: this.progressSummary,
    workoutPlan: this.workoutPlan,
    bookings: this.bookings,
    streakFreezeStatus: this.streakFreezeStatus,
    weeklyTarget: this.weeklyTarget,
    i18n: this.i18n,
  });

  timeOfDay = this.statsEngine.timeOfDay;
  todaysWorkout = this.statsEngine.todaysWorkout;
  dailyQuoteKey = this.statsEngine.dailyQuoteKey;
  planLevel = this.statsEngine.planLevel;
  planMonthlyCap = this.statsEngine.planMonthlyCap;
  monthlyProgressPercent = this.statsEngine.monthlyProgressPercent;
  streakMilestones = this.statsEngine.streakMilestones;
  nextStreakMilestone = this.statsEngine.nextStreakMilestone;
  workoutMilestones = this.statsEngine.workoutMilestones;
  achievementsUnlocked = this.statsEngine.achievementsUnlocked;
  achievementsTotal = this.statsEngine.achievementsTotal;
  daysSinceWeightLog = this.statsEngine.daysSinceWeightLog;
  lastMonthSessions = this.statsEngine.lastMonthSessions;
  monthOverMonth = this.statsEngine.monthOverMonth;
  consistencyPct = this.statsEngine.consistencyPct;
  smartInsights = this.statsEngine.smartInsights;
  checkinCalendar = this.statsEngine.checkinCalendar;
  heatmapActiveCount = this.statsEngine.heatmapActiveCount;
  muscleGroupFocus = this.statsEngine.muscleGroupFocus;
  streakMessage = this.statsEngine.streakMessage;
  subscriptionExpired = this.statsEngine.subscriptionExpired;
  hasAiAccess = this.statsEngine.hasAiAccess;
  aiCardLocked = this.statsEngine.aiCardLocked;
  sessionsRemaining = this.statsEngine.sessionsRemaining;
  nextSession = this.statsEngine.nextSession;
  restPassAllowance = this.statsEngine.restPassAllowance;
  frozenDates = this.statsEngine.frozenDates;
  allFrozenDates = this.statsEngine.allFrozenDates;
  freezesLeft = this.statsEngine.freezesLeft;
  freezeAvailable = this.statsEngine.freezeAvailable;
  frozenToday = this.statsEngine.frozenToday;
  streakAtRisk = this.statsEngine.streakAtRisk;
  weeklyGoalPercent = this.statsEngine.weeklyGoalPercent;
  weeklyGoalMet = this.statsEngine.weeklyGoalMet;
  goalEta = this.statsEngine.goalEta;
  motivationNudge = this.statsEngine.motivationNudge;
  sessionsThisMonth = this.statsEngine.sessionsThisMonth;
  monthlyTarget = this.statsEngine.monthlyTarget;
  totalWorkouts = this.statsEngine.totalWorkouts;
  currentStreak = this.statsEngine.currentStreak;
  weeklyActivity = this.statsEngine.weeklyActivity;
  weeklySessionCount = this.statsEngine.weeklySessionCount;
  weekComparison = this.statsEngine.weekComparison;
  sessionsCompleted = this.statsEngine.sessionsCompleted;
  currentBodyFat = this.statsEngine.currentBodyFat;
  bodyFatChange = this.statsEngine.bodyFatChange;
  currentMuscleMass = this.statsEngine.currentMuscleMass;
  muscleMassChange = this.statsEngine.muscleMassChange;
  weightChange = this.statsEngine.weightChange;
  subscriptionDaysRemaining = this.statsEngine.subscriptionDaysRemaining;
  lastAttendance = this.statsEngine.lastAttendance;
  daysSinceLastWorkout = this.statsEngine.daysSinceLastWorkout;
  weightLogData = this.statsEngine.weightLogData;

  /** Parse a number input, keeping 0 (so it can be rejected) and blank -> null. */
  parseEditNum(v: string): number | null {
    const t = (v ?? '').trim();
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  // ══════════ Account settings modals (extracted to standalone components) ══════════
  showAccountEdit = signal(false);
  showChangePassword = signal(false);
  showDeleteAccount = signal(false);

  openAccountEdit(): void { this.showAccountEdit.set(true); }
  openChangePassword(): void { this.showChangePassword.set(true); }
  openDeleteAccount(): void { this.showDeleteAccount.set(true); }

  // ── Active Sessions ──
  loggingOutAll = signal(false);

  logoutAllSessions(): void {
    if (this.loggingOutAll()) return;
    this.loggingOutAll.set(true);
    this.auth.logout().subscribe({
      next: () => {
        this.auth.clearSession();
        this.router.navigate(['/']);
      },
      error: () => {
        this.auth.clearSession();
        this.router.navigate(['/']);
      },
    });
  }

  /** Empty-state CTA (no active plan) → the plans page. */
  goToPlans(): void {
    this.router.navigate(['/plans']);
  }

  isEditing = signal(false);
  editFirstName = signal('');
  editLastName = signal('');
  editWeight = signal<number | null>(null);
  editHeight = signal<number | null>(null);
  editPhone = signal('');
  editGender = signal('');
  savingEdit = signal(false);
  editError = signal<string | null>(null);
  editImage = signal<string | null>(null);
  editGoal = signal('');
  editTargetWeight = signal<number | null>(null);
  editBodyFat = signal<number | null>(null);
  editMuscle = signal<number | null>(null);

  // Fitness goal options (values match the backend MemberProfile.Goal)
  readonly goalOptions = [
    { value: 'WeightLoss', labelKey: 'memberProfile.dash.goalWeightLoss' },
    { value: 'MuscleGain', labelKey: 'memberProfile.dash.goalMuscleGain' },
    { value: 'Endurance', labelKey: 'memberProfile.dash.goalEndurance' },
    { value: 'GeneralFitness', labelKey: 'memberProfile.dash.goalGeneralFitness' },
  ];

  goalLabelKey = computed(() => {
    const g = this.profile()?.goal;
    return this.goalOptions.find(o => o.value === g)?.labelKey ?? null;
  });

  /** Per-field validation for the edit form (translation keys). */
  editFieldErrors = computed<Record<string, string>>(() => {
    const e: Record<string, string> = {};
    const positive = (v: number | null) => v != null && v <= 0;
    if (!this.editFirstName().trim()) e['firstName'] = 'memberProfile.dash.valRequired';
    if (!this.editLastName().trim()) e['lastName'] = 'memberProfile.dash.valRequired';
    if (positive(this.editWeight())) e['weight'] = 'memberProfile.dash.valPositive';
    if (positive(this.editHeight())) e['height'] = 'memberProfile.dash.valPositive';
    if (positive(this.editTargetWeight())) e['targetWeight'] = 'memberProfile.dash.valPositive';
    if (positive(this.editMuscle())) e['muscle'] = 'memberProfile.dash.valPositive';
    const bf = this.editBodyFat();
    if (bf != null && (bf <= 0 || bf > 100)) e['bodyFat'] = 'memberProfile.dash.valPercent';
    return e;
  });

  editValid = computed(() => Object.keys(this.editFieldErrors()).length === 0);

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

  /** Progress toward the target weight as a 0–100% bar. Uses the first logged
      weight as the starting point; falls back to current weight when there are
      no logs yet (0% until the member makes progress). */
  goalProgress = computed<{ percent: number; current: number; target: number } | null>(() => {
    const current = this.profile()?.weight;
    const target = this.profile()?.targetWeight;
    if (current == null || target == null) return null;
    const data = this.weightLogData();
    const start = data.length ? data[0].weight : current;
    const total = Math.abs(start - target);
    const remaining = Math.abs(current - target);
    const percent = total <= 0
      ? (remaining < 0.5 ? 100 : 0)
      : Math.max(0, Math.min(100, Math.round((1 - remaining / total) * 100)));
    return { percent, current, target };
  });

  goalDelta = computed(() => {
    const w = this.profile()?.weight;
    const t = this.profile()?.targetWeight;
    if (w == null || t == null) return null;
    const diff = Math.round((w - t) * 10) / 10;
    if (Math.abs(diff) <= 0.5) return { state: 'reached', key: 'memberProfile.dash.goalReached', n: 0 };
    if (diff > 0) return { state: 'lose', key: 'memberProfile.dash.kgToGo', n: diff };
    return { state: 'gain', key: 'memberProfile.dash.kgToGain', n: Math.abs(diff) };
  });

  openEdit(): void {
    const p = this.profile();
    if (!p) return;
    this.editFirstName.set(p.firstName || '');
    this.editLastName.set(p.lastName || '');
    this.editWeight.set(p.weight ?? null);
    this.editHeight.set(p.height ?? null);
    this.editPhone.set(p.phoneNumber || '');
    this.editGender.set(p.gender || '');
    this.editImage.set(p.profileImage ?? null);
    this.editGoal.set(p.goal || '');
    this.editTargetWeight.set(p.targetWeight ?? null);
    this.editBodyFat.set(this.currentBodyFat());
    this.editMuscle.set(this.currentMuscleMass());
    this.editError.set(null);
    this.isEditing.set(true);
    // Move focus into the dialog once it renders (a11y: focus management).
    setTimeout(() => {
      document.querySelector<HTMLElement>('.edit-modal input, .edit-modal select')?.focus();
    });
  }

  closeEdit(): void {
    if (this.savingEdit()) return;
    this.isEditing.set(false);
    this.editError.set(null);
  }

  saveEdit(): void {
    const p = this.profile();
    if (!p || this.savingEdit() || !this.editValid()) return;

    const dto: UpdateProfileDto = {
      firstName: this.editFirstName().trim(),
      lastName: this.editLastName().trim(),
      phoneNumber: this.editPhone().trim() || undefined,
      weight: this.editWeight() ?? undefined,
      height: this.editHeight() ?? undefined,
      gender: this.editGender() || undefined,
      profileImage: this.editImage() ?? undefined,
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
          if (result.profile) {
            // The canonical /profile read-back can omit fields (they're gated
            // server-side), which would wipe values we just saved. Keep the
            // freshly-saved data whenever the read-back returns null for it.
            const fresh = result.profile;
            this.profile.set({
              ...fresh,
              goal: fresh.goal ?? dto.goal ?? p.goal,
              targetWeight: fresh.targetWeight ?? dto.targetWeight ?? p.targetWeight,
              weight: fresh.weight ?? dto.weight ?? p.weight,
              height: fresh.height ?? dto.height ?? p.height,
              gender: fresh.gender ?? dto.gender ?? p.gender,
              phoneNumber: fresh.phoneNumber ?? dto.phoneNumber ?? p.phoneNumber,
              profileImage: fresh.profileImage ?? dto.profileImage ?? p.profileImage,
            });
          } else {
            // Refresh failed — apply what we sent
            this.profile.set({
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
            });
          }
          if (result.progress) this.progressSummary.set(result.progress);
          this.savingEdit.set(false);
          this.isEditing.set(false);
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

  // ════════ Celebration modal (streak / achievement) ════════
  showCelebration = signal(false);
  confettiPieces = Array.from({ length: 32 }, (_, i) => ({
    left: (i * 7 + (i % 5) * 11) % 100,
    delay: (i % 8) * 0.13,
    duration: 2.3 + (i % 5) * 0.45,
    color: ['#C6EF2E', '#38BDF8', '#A78BFA', '#FB7185', '#FBBF24'][i % 5],
    size: 6 + (i % 4) * 3,
    round: i % 3 === 0,
  }));

  closeCelebration(): void { this.showCelebration.set(false); }

  /** Confetti only for celebratory tiers (3+ day streak), so a 0/1-day
   *  "welcome back" stays calm and the milestones feel earned. */
  celebrationConfetti = computed(() => this.currentStreak() >= 3);

  /** Pop the streak-tier welcome modal once per browser session. */
  private maybeShowWelcome(): void {
    let seen = false;
    try { seen = sessionStorage.getItem('arena_dash_welcome') === '1'; } catch { seen = false; }
    if (seen) return;
    try { sessionStorage.setItem('arena_dash_welcome', '1'); } catch { /* ignore */ }
    setTimeout(() => this.showCelebration.set(true), 600);
  }

  // After the dashboard data loads (so streak/workout counts are real), run the
  // post-load popups once. A newly-earned achievement takes priority over the
  // generic welcome, so the member never sees two overlays stacked.
  // The welcome only belongs on the member-profile dashboard view, so we hold
  // off until the 'profile' section is active — never on QR/workout/diet/etc.
  private postLoadHandled = false;
  private postLoadEffect = effect(() => {
    if (this.loading()) return;
    if (this.activeSection() !== 'profile') return;
    if (this.postLoadHandled) return;
    this.postLoadHandled = true;
    if (this.checkNewAchievements()) return;
    this.maybeShowWelcome();
  });

  // ════════ Achievement unlocked modal ════════
  // Fires once when a member NEWLY earns a streak/workout milestone. The set of
  // already-earned milestones is persisted; on first ever run we seed it
  // silently so we only celebrate genuinely new unlocks going forward.
  private readonly achievedKey = 'arena_achieved_milestones';
  achievementUnlock = signal<{ icon: string; isEmoji: boolean; labelKey: string; n: number } | null>(null);
  closeAchievement(): void { this.achievementUnlock.set(null); }

  /** Every currently-unlocked milestone, ordered least → most significant. */
  private allUnlockedAchievements(): { key: string; icon: string; isEmoji: boolean; labelKey: string; n: number }[] {
    const out: { key: string; icon: string; isEmoji: boolean; labelKey: string; n: number }[] = [];
    for (const m of this.streakMilestones()) {
      if (m.unlocked) out.push({ key: `streak-${m.days}`, icon: m.icon, isEmoji: false, labelKey: m.labelKey, n: m.days });
    }
    for (const m of this.workoutMilestones()) {
      if (m.unlocked) out.push({ key: `workout-${m.count}`, icon: m.icon, isEmoji: true, labelKey: m.labelKey, n: m.count });
    }
    return out;
  }

  /** Returns true when a newly-earned milestone was found (and queued to celebrate). */
  private checkNewAchievements(): boolean {
    const unlocked = this.allUnlockedAchievements();
    let seen: string[] | null = null;
    try {
      const raw = localStorage.getItem(this.achievedKey);
      seen = raw === null ? null : (JSON.parse(raw) ?? []);
    } catch { seen = []; }

    // First ever run — seed silently, celebrate only future unlocks.
    if (seen === null) {
      try { localStorage.setItem(this.achievedKey, JSON.stringify(unlocked.map(u => u.key))); } catch { /* ignore */ }
      return false;
    }

    const seenSet = new Set(seen);
    const newly = unlocked.filter(u => !seenSet.has(u.key));
    if (!newly.length) return false;

    try { localStorage.setItem(this.achievedKey, JSON.stringify(unlocked.map(u => u.key))); } catch { /* ignore */ }
    // Celebrate the most significant newly-earned milestone.
    const best = newly[newly.length - 1];
    setTimeout(() => this.achievementUnlock.set({ icon: best.icon, isEmoji: best.isEmoji, labelKey: best.labelKey, n: best.n }), 700);
    return true;
  }

  /** Close the top-most open overlay on Escape. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.achievementUnlock()) { this.closeAchievement(); return; }
    if (this.showCelebration()) { this.closeCelebration(); return; }
    if (this.isEditing()) { this.closeEdit(); return; }
  }

  // ════════ Settings ════════
  readonly themeOptions: ('system' | 'light' | 'dark')[] = ['system', 'light', 'dark'];
  currentTheme = computed(() => this.themeService.current);
  setTheme(theme: 'system' | 'light' | 'dark'): void { this.themeService.setTheme(theme); }

  readonly langOptions: { value: Lang; labelKey: string }[] = [
    { value: 'en', labelKey: 'memberProfile.dash.langEnglish' },
    { value: 'ar', labelKey: 'memberProfile.dash.langArabic' },
  ];
  currentLang = computed(() => this.i18n.currentLang());
  switchLang(lang: Lang): void {
    this.i18n.switchLang(lang);
    // Persist the preference server-side so it follows the member across devices.
    if (this.profile()) {
      this.memberService.updateProfile({ preferredLanguage: lang })
        .pipe(catchError(() => of(null)))
        .subscribe();
    }
  }

  loggingOut = signal(false);
  logout(): void {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    this.auth.logout().subscribe({
      next: () => this.router.navigate(['/']),
      error: () => this.router.navigate(['/']),
    });
  }

  goToSubscription(): void {
    this.showSubscriptionModal.set(false);
    this.router.navigate(['/'], { fragment: 'membership' });
  }

  goToHome(): void {
    this.showSubscriptionModal.set(false);
  }

  checkSectionAccess(): void {
    const currentSection = this.activeSection();
    if (['workout', 'diet', 'progress'].includes(currentSection) && !this.hasAiAccess()) {
      this.activeSection.set('profile');
      this.showSubscriptionModal.set(true);
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { section: 'profile' },
        queryParamsHandling: 'merge',
      });
    }
  }

  onSectionChange(section: DashboardSection): void {
    if (['workout', 'diet', 'progress'].includes(section) && !this.hasAiAccess()) {
      this.showSubscriptionModal.set(true);
      return;
    }
    this.activeSection.set(section);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { section },
      queryParamsHandling: 'merge',
    });
  }

  ngOnInit(): void {
    const cached = this.auth.currentUser$.subscribe(user => {
      if (user && user.firstName) {
        this.profile.set(mapAuthToProfile(user as unknown as GetProfileDto));
      }
    });
    cached.unsubscribe();

    this.route.queryParams.subscribe(params => {
      const section = params['section'] as DashboardSection | undefined;
      if (section && this.isValidSection(section)) {
        if (!this.loading()) {
          if (['workout', 'diet', 'progress'].includes(section) && !this.hasAiAccess()) {
            this.activeSection.set('profile');
            this.showSubscriptionModal.set(true);
            this.router.navigate([], {
              relativeTo: this.route,
              queryParams: { section: 'profile' },
              queryParamsHandling: 'merge',
            });
            return;
          }
        }
        this.activeSection.set(section);
      } else {
        this.activeSection.set('profile');
      }
    });

    this.loadData();
  }

  private isValidSection(s: string): s is DashboardSection {
    return ['profile', 'qr', 'workout', 'diet', 'membership', 'progress', 'settings', 'mybookings'].includes(s);
  }

  userSubscriptions = signal<UserSubscriptionDto[]>([]);
  loadingSubscriptions = signal(false);

  loadData(): void {
    this.loading.set(true);
    this.statsLoading.set(true);
    this.error.set(null);

    this.memberService.getProfile().pipe(
      catchError(err => {
        let msg = 'Failed to load profile';
        if (err?.status) msg += ` (HTTP ${err.status})`;
        if (err?.message) msg += `: ${err.message}`;
        this.error.set(msg);
        return of(null);
      })
    ).subscribe(data => {
      if (!data) {
        this.loading.set(false);
        this.statsLoading.set(false);
        return;
      }
      this.profile.set(data);
      // Profile is ready → render the dashboard shell immediately; the
      // secondary data below streams in without blocking the whole page.
      this.loading.set(false);

      this.checkSectionAccess();

      this.loadSubscriptions(data.memberProfileId);
      this.loadBookings(data.memberProfileId || data.id || '');
      this.loadWorkoutPlan();
      this.loadStreakFreezeStatus();
      const memberProfileId = data.memberProfileId || data.id || '';
      if (!memberProfileId) {
        this.statsLoading.set(false);
        return;
      }
      forkJoin({
        attendances: this.progressService.getAttendances(memberProfileId).pipe(
          catchError(() => of([] as AttendanceRecord[]))
        ),
        progress: this.progressService.getProgress().pipe(
          catchError(() => of(null as ProgressSummaryDto | null))
        ),
      }).subscribe(result => {
        this.attendances.set(result.attendances);
        this.progressSummary.set(result.progress);
        this.statsLoading.set(false);
      });
    });
  }

  loadWorkoutPlan(): void {
    this.loadingWorkoutPlan.set(true);
    this.workoutSvc.getActiveWorkoutPlan().pipe(
      // The /active endpoint may return a summary without nested days — fetch the
      // full plan by id in that case so exercise weights are available.
      switchMap(plan => (plan?.days?.length ? of(plan) : (plan?.id ? this.workoutSvc.getWorkoutPlanById(plan.id) : of(plan)))),
      catchError(() => of(null as WorkoutPlanDto | null))
    ).subscribe(plan => {
      this.workoutPlan.set(plan ?? null);
      this.loadingWorkoutPlan.set(false);
    });
  }

  loadBookings(memberProfileId: string): void {
    if (!memberProfileId) return;
    this.loadingBookings.set(true);
    this.bookingService.getBookings(memberProfileId).pipe(
      catchError(() => of([] as BookingDto[]))
    ).subscribe(b => {
      this.bookings.set(b ?? []);
      this.loadingBookings.set(false);
    });
  }

  loadSubscriptions(memberProfileId: string): void {
    this.loadingSubscriptions.set(true);
    this.memberService.getUserSubscriptions(memberProfileId).pipe(
      catchError(err => {
        console.error('Failed to load subscriptions', err);
        return of([]);
      })
    ).subscribe(subs => {
      this.userSubscriptions.set(subs);
      this.loadingSubscriptions.set(false);
    });
  }
}

export { MemberProfile as ProfileComponent };
