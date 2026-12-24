import { signal, computed } from '@angular/core';
import { NutritionService } from '../../../core/services/nutrition';
import { MealImageAnalysisDto, DailyNutritionSummaryDto, MealLogResponseDto } from '../../../core/models/nutrition';

export interface MealImageAnalysisDeps {
  nutritionService: NutritionService;
  translate: (key: string) => string;
}

/** The AI meal-photo analysis flow (pick a photo, analyze + log it, undo, and
 *  the resulting daily calorie summary / today's-meals tracking) pulled out of
 *  Nutritionplan so that god-component stays focused on plan browsing. Every
 *  member here was moved verbatim from nutritionplan.ts - same names, same
 *  bodies - only `this.<service>` now resolves against the injected
 *  dependencies instead of the component. */
export class MealImageAnalysisEngine {
  private nutritionService: NutritionService;
  private translate: (key: string) => string;

  constructor(deps: MealImageAnalysisDeps) {
    this.nutritionService = deps.nutritionService;
    this.translate = deps.translate;
  }

  dailySummary = signal<DailyNutritionSummaryDto | null>(null);

  // Track meals logged during this session for the Today's Meals section
  todayMealLogs = signal<MealLogResponseDto[]>([]);
  dailyMealCount = computed(() => this.todayMealLogs().length);

  selectedMealImage   = signal<File | null>(null);
  mealImagePreview    = signal<string | null>(null);
  mealAnalysis        = signal<MealImageAnalysisDto | null>(null);
  mealAnalysisLoading = signal(false);
  mealAnalysisError   = signal<string | null>(null);
  lastLoggedMeal      = signal<MealLogResponseDto | null>(null);
  mealUndoLoading     = signal(false);

  loadDailySummary(): void {
    this.nutritionService.getDailySummary().subscribe({
      next:  (summary) => this.dailySummary.set(summary),
      error: ()        => this.dailySummary.set(null),
    });
  }

  onMealImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file  = input.files?.[0] ?? null;
    this.mealAnalysis.set(null);
    this.mealAnalysisError.set(null);
    this.selectedMealImage.set(file);
    const oldPreview = this.mealImagePreview();
    if (oldPreview) URL.revokeObjectURL(oldPreview);
    if (!file) { this.mealImagePreview.set(null); return; }
    if (!file.type.startsWith('image/')) {
      this.mealImagePreview.set(null);
      this.selectedMealImage.set(null);
      this.mealAnalysisError.set(this.translate('nutrition.mealImageInvalid'));
      return;
    }
    this.mealImagePreview.set(URL.createObjectURL(file));
  }

  analyzeSelectedMealImage(): void {
    const file = this.selectedMealImage();
    if (!file || this.mealAnalysisLoading()) return;
    this.mealAnalysisLoading.set(true);
    this.mealAnalysisError.set(null);
    this.nutritionService.analyzeAndLogMeal(file).subscribe({
      next: (result) => {
        this.mealAnalysis.set(result.analysis);
        this.lastLoggedMeal.set(result.loggedMeal ?? null);
        if (result.loggedMeal) {
          this.todayMealLogs.update(logs => [...logs, result.loggedMeal!]);
        }
        if (result.dailySummary) {
          this.dailySummary.set(result.dailySummary);
        } else {
          this.loadDailySummary();
        }
        this.mealAnalysisLoading.set(false);
      },
      error: (error) => {
        const message = error?.message
          ? error.message
          : typeof error?.error === 'string'
          ? error.error
          : this.translate('nutrition.mealImageError');
        this.mealAnalysisError.set(message);
        this.mealAnalysisLoading.set(false);
      },
    });
  }

  undoLastMeal(): void {
    const logged = this.lastLoggedMeal();
    if (!logged || this.mealUndoLoading()) return;
    this.mealUndoLoading.set(true);
    this.nutritionService.deleteMealLog(logged.id).subscribe({
      next: (summary) => {
        this.dailySummary.set(summary);
        // Remove the undone meal from the today logs
        this.todayMealLogs.update(logs => logs.filter(l => l.id !== logged.id));
        this.lastLoggedMeal.set(null);
        this.mealAnalysis.set(null);
        this.mealUndoLoading.set(false);
      },
      error: (error) => {
        const message = error?.message
          ? error.message
          : typeof error?.error === 'string'
          ? error.error
          : this.translate('nutrition.mealImageError');
        this.mealAnalysisError.set(message);
        this.mealUndoLoading.set(false);
      },
    });
  }

  clearMealImageAnalysis(fileInput?: HTMLInputElement): void {
    const oldPreview = this.mealImagePreview();
    if (oldPreview) URL.revokeObjectURL(oldPreview);
    this.selectedMealImage.set(null);
    this.mealImagePreview.set(null);
    this.mealAnalysis.set(null);
    this.mealAnalysisError.set(null);
    this.lastLoggedMeal.set(null);
    if (fileInput) fileInput.value = '';
  }

  destroy(): void {
    const preview = this.mealImagePreview();
    if (preview) URL.revokeObjectURL(preview);
  }
}
