export type DoseUnit = 'мг' | 'г' | 'мкг' | 'таб.' | 'капли';

export type MedicationCategory =
  | 'Антидепрессант'
  | 'Нормотимик'
  | 'Анксиолитик'
  | 'Поддержка'
  | 'Другое';

export interface TitrationStep {
  id: string;
  startDate: string; // YYYY-MM-DD (inclusive)
  endDate?: string;  // YYYY-MM-DD (inclusive, undefined means ongoing)
  dailyDose: number; // Total daily dose in medication's unit
  label?: string;    // Optional human label e.g. "Адаптация", "Целевая доза"
}

export interface DoseLock {
  isLocked: boolean;
  lockedDose: number; // Fixed daily dose
  lockedAt: string;   // YYYY-MM-DD
  note?: string;      // e.g. "Зафиксировано по рекомендации врача"
}

export interface Medication {
  id: string;
  name: string;
  category: MedicationCategory;
  unit: DoseUnit;
  /** Optional single-tablet strength in same unit (e.g. 50 mg per tablet) to compute ¼ / ½ / 1½ tablets */
  tabletStrength?: number;
  /** Scheduled intake times in HH:MM 24h format */
  times: string[];
  /** Schedule mode: automatic gradual escalation/tapering by calendar OR fixed constant dose */
  scheduleMode: 'titration' | 'fixed';
  /** Base dose used when scheduleMode === 'fixed' */
  fixedDailyDose: number;
  /** Calendar titration phases sorted chronologically by startDate */
  titrationSteps: TitrationStep[];
  /** Optional dose lock that overrides automatic titration increases from lockedAt onward */
  doseLock?: DoseLock;
  /** Intake instructions e.g. "После завтрака", "Перед сном" */
  instructions?: string;
  /** Optional remaining tablets/units inventory */
  stockCount?: number;
  /** Pause tracking without deleting history */
  isActive: boolean;
  createdAt: string;
}

export type IntakeStatus = 'taken' | 'skipped' | 'snoozed';

export interface IntakeLog {
  id: string; // Deterministic: `${medicationId}__${date}__${scheduledTime}`
  medicationId: string;
  date: string;          // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  doseTaken: number;     // Dose per this single intake slot
  unit: DoseUnit;
  status: IntakeStatus;
  actualTime?: string;   // HH:MM actual recorded time
  snoozedUntil?: string; // HH:MM
  note?: string;
}

export type MoodState = 'calm' | 'steady' | 'tired' | 'anxious';

export interface DailyCheckIn {
  date: string; // YYYY-MM-DD
  mood: MoodState;
  note: string;
}

export interface ReminderSettings {
  enabled: boolean;
  soundEnabled: boolean;
  showGramsEquivalent: boolean;
  snoozeMinutes: number;
  advanceMinutes: number;
}

export interface ScheduledDoseInstance {
  key: string; // `${medicationId}__${date}__${scheduledTime}`
  medication: Medication;
  date: string;
  scheduledTime: string;
  slotIndex: number;
  slotsPerDay: number;
  doseForSlot: number;
  dailyDose: number;
  stepIndex: number; // -1 if fixed or locked
  totalSteps: number;
  isLocked: boolean;
  isStepTransitionDay: boolean;
  previousDayDailyDose?: number;
  nextStepDate?: string;
  nextStepDose?: number;
  daysUntilNextStep?: number;
  log?: IntakeLog;
}

export type NoteTint = 'mist' | 'peach' | 'dawn' | 'dusk';

export interface BoardNote {
  id: string;
  title: string;
  content: string;
  tint: NoteTint;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ActiveTab = 'today' | 'course' | 'notes' | 'journal' | 'settings';
