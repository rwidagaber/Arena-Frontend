import {
  Component, OnInit, inject, signal, computed, effect,
  ChangeDetectionStrategy, input,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { catchError, of } from 'rxjs';
import { WorkoutService } from '../../../core/services/workout';
import type { WorkoutPlanDto, WorkoutDayDto, WorkoutExerciseDto } from '../../../core/models/workout';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { ThemeService } from '../../../core/services/themeservice';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { WorkoutLocalizer } from './workout-localization';
import { getYouTubeVideoId, getYouTubeEmbedUrl, isKnownUnavailableVideo, getYouTubeThumbnailUrl, canEmbedVideo } from './workout-youtube.util';

@Component({
  selector: 'app-workout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Default,
  imports: [CommonModule, TranslateModule],
  templateUrl: './workout.html',
  styleUrl: './workout.css',
})
export class WorkoutComponent implements OnInit {

  readonly t         = inject(TranslateService);
  private workoutSvc = inject(WorkoutService);
  private themeSvc   = inject(ThemeService);
  private sanitizer  = inject(DomSanitizer);

  memberProfileId = input<string>('');

  isDarkMode = computed(() => this.themeSvc.isDark);

  // ── View state ────────────────────────────────────────────────────────────────
  view             = signal<'plans' | 'plan-detail' | 'exercise-detail'>('plans');
  plans            = signal<WorkoutPlanDto[]>([]);
  selectedPlan     = signal<WorkoutPlanDto | null>(null);
  selectedDayId    = signal<string | null>(null);
  selectedExercise = signal<WorkoutExerciseDto | null>(null);
  loading          = signal(true);
  error            = signal<string | null>(null);

  // ── Video state ────────────────────────────────────────────────────────────────
  playVideo = signal(false);
  videoLoading = signal(false);
  // Cache the sanitized embed URL per source URL. `bypassSecurityTrustResourceUrl`
  // returns a NEW object each call, so calling it straight from the template
  // binding makes Angular re-set the iframe `src` on every change-detection pass —
  // reloading the player constantly so the video never actually plays.
  private safeEmbedUrlCache = new Map<string, SafeResourceUrl>();

  // ── Animated counter ──────────────────────────────────────────────────────────
  animatedCount = signal<number>(0);

  startCounter(target: number) {
    this.animatedCount.set(0);
    if (target === 0) return;

    const duration = 1500;
    const steps = 50;
    const stepTime = duration / steps;
    const increment = target / steps;

    let currentCount = 0;

    const timer = setInterval(() => {
      currentCount += increment;

      if (currentCount >= target) {
        this.animatedCount.set(target);
        clearInterval(timer);
      } else {
        this.animatedCount.set(Math.ceil(currentCount));
      }
    }, stepTime);
  }

  // ── Filters ───────────────────────────────────────────────────────────────────
  searchQuery    = signal('');
  showActiveOnly = signal(false);

  /** آخر plan في الـ array = أحدث plan اتضاف — لازم يكون قبل filteredPlans */
  latestPlanId = computed(() => {
    const plans = this.plans();
    return plans.length ? plans[plans.length - 1].id : null;
  });

 filteredPlans = computed<WorkoutPlanDto[]>(() => {
  const q        = this.searchQuery().toLowerCase().trim();
  const active   = this.showActiveOnly();
  const latestId = this.latestPlanId();

  return [...this.plans()].reverse().filter(p => {
    const matchSearch = !q || p.name.toLowerCase().includes(q);
    const matchActive = !active || p.id === latestId;
    return matchSearch && matchActive;
  });
});

  // ── Pagination ────────────────────────────────────────────────────────────────
  currentPage = signal(0);
  pageSize = 8;

  totalPages = computed(() => Math.max(1, Math.ceil(this.filteredPlans().length / this.pageSize)));

  paginatedPlans = computed(() => {
    const start = this.currentPage() * this.pageSize;
    return this.filteredPlans().slice(start, start + this.pageSize);
  });

  goToPage(page: number): void {
    if (page >= 0 && page < this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  pageArray(): number[] {
    return Array.from({ length: this.totalPages() }, (_, i) => i);
  }

  private resetPageOnFilter = effect(() => {
    this.searchQuery();
    this.showActiveOnly();
    this.currentPage.set(0);
  });

  selectedDay = computed<WorkoutDayDto | null>(() => {
    const plan = this.selectedPlan();
    const id   = this.selectedDayId();
    if (!plan) return null;
    return plan.days?.find(d => d.id === id) ?? plan.days?.[0] ?? null;
  });

  // ── Lifecycle ─────────────────────────────────────────────────────────────────
  ngOnInit(): void { this.loadData(); }

  loadData(): void {
    this.loading.set(true);
    this.error.set(null);
    this.workoutSvc.getMyWorkoutPlans().pipe(
      catchError(() => {
        this.error.set(this.t.instant('workout.loadError'));
        return of([]);
      })
    ).subscribe(plans => {
      this.plans.set(plans);
      this.loading.set(false);
      setTimeout(() => {
        const totalPlans = this.filteredPlans().length;
        this.startCounter(totalPlans);
      }, 300);
    });
  }

  // ── Navigation ────────────────────────────────────────────────────────────────
  openPlan(plan: WorkoutPlanDto): void {
    this.loading.set(true);
    this.workoutSvc.getWorkoutPlanById(plan.id).pipe(
      catchError(() => {
        this.error.set(this.t.instant('workout.loadError'));
        this.loading.set(false);
        return of(null);
      })
    ).subscribe(fullPlan => {
      if (!fullPlan) return;
      this.selectedPlan.set(fullPlan);
      this.selectedDayId.set(fullPlan.days?.[0]?.id ?? null);
      this.view.set('plan-detail');
      this.loading.set(false);
    });
  }

  openExercise(ex: WorkoutExerciseDto): void {
    this.selectedExercise.set(ex);
    this.view.set('exercise-detail');
    this.playVideo.set(false);
    this.videoLoading.set(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  goBack(): void {
    if (this.view() === 'plan-detail') {
      this.selectedPlan.set(null);
      this.view.set('plans');
    } else if (this.view() === 'exercise-detail') {
      this.selectedExercise.set(null);
      this.playVideo.set(false);
      this.view.set('plan-detail');
    }
  }

  selectDay(dayId: string): void { this.selectedDayId.set(dayId); }

  // ── Plan Images ───────────────────────────────────────────────────────────────
  private readonly planImages: string[] = [
    'assets/images/scale.jpg',
    'assets/images/mat.jpg',
    'assets/images/dumble.jpg',
    'assets/images/weight.jpeg',
    'assets/images/calis.jpeg',
    'assets/images/stick.jpeg',
    'assets/images/steal.jpeg',
    'assets/images/hand.jpeg',
  ];

  getPlanImage(index: number): string {
    return this.planImages[index % this.planImages.length];
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  getTotalExercises(plan: WorkoutPlanDto): number {
    return plan.days?.reduce((s, d) => s + (d.exercises?.length ?? 0), 0) ?? 0;
  }

  getEstimatedKcal(plan: WorkoutPlanDto): number {
    return this.getTotalExercises(plan) * 50;
  }

  // ── Exercise/plan localization — see workout-localization.ts ──
  private localizer = new WorkoutLocalizer(this.t);

  isArabic(): boolean { return this.localizer.isArabic(); }
  getLocalizedName(ex: WorkoutExerciseDto): string { return this.localizer.getLocalizedName(ex); }
  getLocalizedDescription(ex: WorkoutExerciseDto): string { return this.localizer.getLocalizedDescription(ex); }
  getLocalizedEquipment(ex: WorkoutExerciseDto): string { return this.localizer.getLocalizedEquipment(ex); }
  getLocalizedInstructions(ex: WorkoutExerciseDto): string[] { return this.localizer.getLocalizedInstructions(ex); }
  getLocalizedBreathing(ex: WorkoutExerciseDto): string { return this.localizer.getLocalizedBreathing(ex); }
  getLocalizedCommonMistakes(ex: WorkoutExerciseDto): string[] { return this.localizer.getLocalizedCommonMistakes(ex); }
  getLocalizedSafetyTips(ex: WorkoutExerciseDto): string[] { return this.localizer.getLocalizedSafetyTips(ex); }
  getLocalizedDifficulty(ex: WorkoutExerciseDto): string { return this.localizer.getLocalizedDifficulty(ex); }
  getLocalizedCategory(ex: WorkoutExerciseDto): string { return this.localizer.getLocalizedCategory(ex); }
  getLocalizedPrimaryMuscles(ex: WorkoutExerciseDto): string[] { return this.localizer.getLocalizedPrimaryMuscles(ex); }
  getLocalizedSecondaryMuscles(ex: WorkoutExerciseDto): string[] { return this.localizer.getLocalizedSecondaryMuscles(ex); }
  muscleGroupIcon(group: string): string { return this.localizer.muscleGroupIcon(group); }
  translateMuscleGroup(group: string): string { return this.localizer.translateMuscleGroup(group); }
  getMuscleGroupColor(group: string): string { return this.localizer.getMuscleGroupColor(group); }
  difficultyClass(ex: WorkoutExerciseDto): string { return this.localizer.difficultyClass(ex); }
  translateDifficulty(ex: WorkoutExerciseDto): string { return this.localizer.translateDifficulty(ex); }
  translateDayName(dayName: string): string { return this.localizer.translateDayName(dayName); }
  sortedDays(plan: WorkoutPlanDto): WorkoutDayDto[] { return this.localizer.sortedDays(plan); }
  hasMuscles(ex: WorkoutExerciseDto): boolean { return this.localizer.hasMuscles(ex); }
  hasEquipment(ex: WorkoutExerciseDto): boolean { return this.localizer.hasEquipment(ex); }
  parseJsonArray(val: string | null | undefined): string[] { return this.localizer.parseJsonArray(val); }

  trackByPlan(_: number, p: WorkoutPlanDto)         { return p.id; }
  trackByDay(_: number, d: WorkoutDayDto)           { return d.id; }
  trackByExercise(_: number, e: WorkoutExerciseDto) { return e.id; }

  // ── YouTube embedding — see workout-youtube.util.ts ──
  getYouTubeVideoId(url: string | null | undefined): string | null { return getYouTubeVideoId(url); }
  getYouTubeEmbedUrl(url: string | null | undefined): string | null { return getYouTubeEmbedUrl(url); }
  isKnownUnavailableVideo(url: string | null | undefined): boolean { return isKnownUnavailableVideo(url); }
  getYouTubeThumbnailUrl(url: string | null | undefined): string | null { return getYouTubeThumbnailUrl(url); }
  canEmbedVideo(url: string | null | undefined): boolean { return canEmbedVideo(url); }

  onVideoPlay(): void {
    this.playVideo.set(true);
    this.videoLoading.set(true);
    // Safety net: cross-origin YouTube iframes don't always fire a `load` event,
    // which would otherwise leave the spinner stuck over a playing video. Clear
    // the loading state after a short delay regardless.
    setTimeout(() => this.videoLoading.set(false), 2500);
  }

  onVideoIframeLoad(): void {
    this.videoLoading.set(false);
  }

  getSafeEmbedUrl(url: string | null | undefined): SafeResourceUrl | null {
    const embedUrl = this.getYouTubeEmbedUrl(url);
    if (!embedUrl) return null;
    let safe = this.safeEmbedUrlCache.get(embedUrl);
    if (!safe) {
      safe = this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl);
      this.safeEmbedUrlCache.set(embedUrl, safe);
    }
    return safe;
  }
}