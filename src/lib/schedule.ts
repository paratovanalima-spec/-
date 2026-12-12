import {
  DailyCheckIn,
  DoseUnit,
  IntakeLog,
  Medication,
  ScheduledDoseInstance,
  TitrationStep,
} from '../types';

/** Format a local Date into YYYY-MM-DD */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse YYYY-MM-DD into a local Date at noon (avoids DST shifts) */
export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/** Add days to a YYYY-MM-DD date key */
export function addDays(dateKey: string, delta: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

/** Calendar day difference: target - base */
export function diffDays(baseKey: string, targetKey: string): number {
  const a = parseDateKey(baseKey).getTime();
  const b = parseDateKey(targetKey).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** Format HH:MM from a Date */
export function toTimeHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Convert HH:MM to minutes since midnight */
export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function roundDose(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/** Format clean Russian decimal without trailing zeros */
export function formatNumber(val: number): string {
  const rounded = roundDose(val);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

/** Format dose string with optional grams equivalent (e.g. "50 мг (0,05 г)") */
export function formatDose(
  amount: number,
  unit: DoseUnit,
  showGramsEquivalent = false
): string {
  const primary = `${formatNumber(amount)} ${unit}`;
  if (showGramsEquivalent && unit === 'мг' && amount > 0) {
    const grams = roundDose(amount / 1000);
    return `${primary} · ${String(grams).replace('.', ',')} г`;
  }
  return primary;
}

/** Format human-friendly tablet count from dose and single-tablet strength */
export function formatTabletCount(dose: number, tabletStrength?: number): string | null {
  if (!tabletStrength || tabletStrength <= 0 || dose <= 0) return null;
  const ratio = dose / tabletStrength;
  const roundedQuarter = Math.round(ratio * 4) / 4;
  if (Math.abs(ratio - roundedQuarter) < 0.03) {
    const whole = Math.floor(roundedQuarter);
    const frac = roundedQuarter - whole;
    const fracMap: Record<number, string> = {
      0.25: '¼',
      0.5: '½',
      0.75: '¾',
    };
    const fracStr = fracMap[frac] ?? '';
    if (whole === 0 && fracStr) return `${fracStr} таб.`;
    if (whole > 0 && fracStr) return `${whole}${fracStr} таб.`;
    return `${whole} таб.`;
  }
  return `${formatNumber(Math.round(ratio * 10) / 10)} таб.`;
}

/** Russian pluralization for days */
export function pluralDays(n: number): string {
  const abs = Math.abs(n);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} дня`;
  return `${n} дней`;
}

/** Auto-generate sequential titration steps from start to target dose or target date */
export function generateTitrationSteps(params: {
  startDate: string;
  startDose: number;
  targetDose: number;
  stepIncrement: number;
  intervalDays: number;
}): TitrationStep[] {
  const { startDate, startDose, targetDose, intervalDays } = params;
  const stepSize = Math.abs(params.stepIncrement);
  if (stepSize <= 0 || intervalDays <= 0 || startDose === targetDose) {
    return [
      {
        id: `step-${Date.now()}-0`,
        startDate,
        dailyDose: roundDose(startDose),
        label: 'Основная доза',
      },
    ];
  }

  const direction = targetDose > startDose ? 1 : -1;
  const steps: TitrationStep[] = [];
  let currentDose = roundDose(startDose);
  let currentStart = startDate;
  let guard = 0;

  while (guard < 24) {
    guard += 1;
    const reachedTarget =
      direction > 0 ? currentDose >= targetDose : currentDose <= targetDose;

    if (reachedTarget) {
      steps.push({
        id: `step-${guard}-${currentStart}`,
        startDate: currentStart,
        dailyDose: roundDose(targetDose),
        label: 'Целевая доза',
      });
      break;
    }

    const endDate = addDays(currentStart, intervalDays - 1);
    steps.push({
      id: `step-${guard}-${currentStart}`,
      startDate: currentStart,
      endDate,
      dailyDose: roundDose(currentDose),
      label: guard === 1 ? 'Стартовый этап' : `Этап ${guard}`,
    });

    const nextDose = roundDose(currentDose + direction * stepSize);
    currentDose =
      direction > 0 ? Math.min(nextDose, targetDose) : Math.max(nextDose, targetDose);
    currentStart = addDays(endDate, 1);
  }

  return steps;
}

const sortedStepsCache = new WeakMap<Medication, TitrationStep[]>();
const sortedTimesCache = new WeakMap<Medication, string[]>();

export function getSortedSteps(med: Medication): TitrationStep[] {
  const cached = sortedStepsCache.get(med);
  if (cached) return cached;
  const sorted =
    med.titrationSteps.length <= 1
      ? med.titrationSteps
      : [...med.titrationSteps].sort((a, b) => a.startDate.localeCompare(b.startDate));
  sortedStepsCache.set(med, sorted);
  return sorted;
}

function getSortedTimes(med: Medication): string[] {
  const cached = sortedTimesCache.get(med);
  if (cached) return cached;
  const sorted = med.times.length <= 1 ? med.times : [...med.times].sort();
  sortedTimesCache.set(med, sorted);
  return sorted;
}

/** Shift current and upcoming titration steps forward by N days ("Удержать дозу") */
export function extendCurrentStep(
  med: Medication,
  referenceDate: string,
  extraDays: number
): Medication {
  if (med.scheduleMode !== 'titration' || med.titrationSteps.length === 0) return med;
  const sorted = getSortedSteps(med);
  const activeIdx = findStepIndexInSorted(sorted, referenceDate);
  if (activeIdx < 0) return med;

  const updated = sorted.map((step, idx) => {
    if (idx < activeIdx) return step;
    if (idx === activeIdx) {
      return {
        ...step,
        endDate: step.endDate ? addDays(step.endDate, extraDays) : undefined,
      };
    }
    return {
      ...step,
      startDate: addDays(step.startDate, extraDays),
      endDate: step.endDate ? addDays(step.endDate, extraDays) : undefined,
    };
  });

  return {
    ...med,
    titrationSteps: updated,
  };
}

function findStepIndexInSorted(sorted: TitrationStep[], dateKey: string): number {
  if (sorted.length === 0) return -1;
  let matched = -1;
  for (let i = 0; i < sorted.length; i++) {
    const step = sorted[i];
    if (dateKey >= step.startDate) {
      if (!step.endDate || dateKey <= step.endDate) {
        matched = i;
      } else if (i === sorted.length - 1) {
        matched = i;
      }
    } else {
      break;
    }
  }
  return matched;
}

export function findStepIndexForDate(steps: TitrationStep[], dateKey: string): number {
  if (steps.length === 0) return -1;
  const sorted =
    steps.length <= 1
      ? steps
      : [...steps].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return findStepIndexInSorted(sorted, dateKey);
}

export interface ResolvedDoseForDate {
  dailyDose: number;
  stepIndex: number;
  totalSteps: number;
  isLocked: boolean;
  isStepTransitionDay: boolean;
  previousDayDailyDose?: number;
  nextStepDate?: string;
  nextStepDose?: number;
  daysUntilNextStep?: number;
  activeStep?: TitrationStep;
}

/** Resolve exact daily dosage, titration status, and upcoming calendar changes for any date */
export function resolveMedicationDoseForDate(
  med: Medication,
  dateKey: string
): ResolvedDoseForDate | null {
  if (!med.isActive) return null;

  // If dose is locked on or before dateKey, return locked dose
  if (med.doseLock?.isLocked && dateKey >= med.doseLock.lockedAt) {
    return {
      dailyDose: med.doseLock.lockedDose,
      stepIndex: -1,
      totalSteps: med.titrationSteps.length,
      isLocked: true,
      isStepTransitionDay: false,
    };
  }

  if (med.scheduleMode === 'fixed' || med.titrationSteps.length === 0) {
    return {
      dailyDose: med.fixedDailyDose,
      stepIndex: -1,
      totalSteps: 0,
      isLocked: false,
      isStepTransitionDay: false,
    };
  }

  const sorted = getSortedSteps(med);
  // If date is before the course starts, medication is not scheduled yet
  if (dateKey < sorted[0].startDate) {
    return null;
  }

  const idx = findStepIndexInSorted(sorted, dateKey);
  if (idx < 0) return null;

  const activeStep = sorted[idx];
  const nextStep = sorted[idx + 1];
  const prevStep = idx > 0 ? sorted[idx - 1] : undefined;
  const isStepTransitionDay = idx > 0 && activeStep.startDate === dateKey;

  return {
    dailyDose: activeStep.dailyDose,
    stepIndex: idx,
    totalSteps: sorted.length,
    isLocked: false,
    isStepTransitionDay,
    previousDayDailyDose: prevStep?.dailyDose,
    nextStepDate: nextStep?.startDate,
    nextStepDose: nextStep?.dailyDose,
    daysUntilNextStep: nextStep ? diffDays(dateKey, nextStep.startDate) : undefined,
    activeStep,
  };
}

/** Build all scheduled intake slots for a given date sorted chronologically */
export function getScheduledDosesForDate(
  medications: Medication[],
  logs: Record<string, IntakeLog>,
  dateKey: string
): ScheduledDoseInstance[] {
  const result: ScheduledDoseInstance[] = [];

  for (let mIdx = 0; mIdx < medications.length; mIdx++) {
    const med = medications[mIdx];
    const resolved = resolveMedicationDoseForDate(med, dateKey);
    if (!resolved || resolved.dailyDose <= 0) continue;

    const times = getSortedTimes(med);
    const count = Math.max(1, times.length);
    const dosePerSlot = roundDose(resolved.dailyDose / count);

    for (let slotIndex = 0; slotIndex < times.length; slotIndex++) {
      const time = times[slotIndex];
      const key = `${med.id}__${dateKey}__${time}`;
      result.push({
        key,
        medication: med,
        date: dateKey,
        scheduledTime: time,
        slotIndex,
        slotsPerDay: count,
        doseForSlot: dosePerSlot,
        dailyDose: resolved.dailyDose,
        stepIndex: resolved.stepIndex,
        totalSteps: resolved.totalSteps,
        isLocked: resolved.isLocked,
        isStepTransitionDay: resolved.isStepTransitionDay,
        previousDayDailyDose: resolved.previousDayDailyDose,
        nextStepDate: resolved.nextStepDate,
        nextStepDose: resolved.nextStepDose,
        daysUntilNextStep: resolved.daysUntilNextStep,
        log: logs[key],
      });
    }
  }

  if (result.length > 1) {
    result.sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
  }
  return result;
}

/** Check if any medication has a calendar titration step transition on a given date */
export function getTitrationTransitionsForDate(
  medications: Medication[],
  dateKey: string
): Array<{ med: Medication; fromDose: number; toDose: number }> {
  const transitions: Array<{ med: Medication; fromDose: number; toDose: number }> = [];
  for (let mIdx = 0; mIdx < medications.length; mIdx++) {
    const med = medications[mIdx];
    if (!med.isActive || med.scheduleMode !== 'titration') continue;
    if (med.doseLock?.isLocked && dateKey >= med.doseLock.lockedAt) continue;
    const sorted = getSortedSteps(med);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startDate === dateKey) {
        transitions.push({
          med,
          fromDose: sorted[i - 1].dailyDose,
          toDose: sorted[i].dailyDose,
        });
      }
    }
  }
  return transitions;
}

/** Russian date formatters */
const MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];
const MONTHS_NOMINATIVE = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];
const WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const WEEKDAYS_FULL = [
  'воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота',
];

export function formatRussianDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${d.getDate()} ${MONTHS_GENITIVE[d.getMonth()]}`;
}

export function formatRussianDateWithWeekday(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${WEEKDAYS_FULL[d.getDay()]}, ${d.getDate()} ${MONTHS_GENITIVE[d.getMonth()]}`;
}

export function formatRussianMonthYear(year: number, monthIndex: number): string {
  return `${MONTHS_NOMINATIVE[monthIndex]} ${year}`;
}

export function getWeekdayShort(dateKey: string): string {
  return WEEKDAYS_SHORT[parseDateKey(dateKey).getDay()];
}

/** Build thoughtful initial starter medications + recent history anchored to real device date */
export function createInitialSeedData(): {
  medications: Medication[];
  logs: Record<string, IntakeLog>;
  checkIns: Record<string, DailyCheckIn>;
} {
  const today = toDateKey(new Date());

  const sertralineStart = addDays(today, -5);
  const sertralineSteps = generateTitrationSteps({
    startDate: sertralineStart,
    startDose: 25,
    targetDose: 100,
    stepIncrement: 25,
    intervalDays: 7,
  });

  const lamotrigineStart = addDays(today, -10);
  const lamotrigineSteps = generateTitrationSteps({
    startDate: lamotrigineStart,
    startDose: 25,
    targetDose: 100,
    stepIncrement: 25,
    intervalDays: 14,
  });

  const medications: Medication[] = [
    {
      id: 'med-sertraline',
      name: 'Сертралин',
      category: 'Антидепрессант',
      unit: 'мг',
      tabletStrength: 50,
      times: ['09:00'],
      scheduleMode: 'titration',
      fixedDailyDose: 50,
      titrationSteps: sertralineSteps,
      instructions: 'После завтрака, запивая стаканом воды',
      stockCount: 24,
      isActive: true,
      createdAt: sertralineStart,
    },
    {
      id: 'med-lamotrigine',
      name: 'Ламотриджин',
      category: 'Нормотимик',
      unit: 'мг',
      tabletStrength: 25,
      times: ['21:00'],
      scheduleMode: 'titration',
      fixedDailyDose: 50,
      titrationSteps: lamotrigineSteps,
      instructions: 'Вечером, в одно и то же время',
      stockCount: 28,
      isActive: true,
      createdAt: lamotrigineStart,
    },
    {
      id: 'med-magnesium',
      name: 'Магний B6',
      category: 'Поддержка',
      unit: 'мг',
      tabletStrength: 400,
      times: ['21:30'],
      scheduleMode: 'fixed',
      fixedDailyDose: 400,
      titrationSteps: [],
      doseLock: {
        isLocked: true,
        lockedDose: 400,
        lockedAt: addDays(today, -10),
        note: 'Постоянная поддерживающая доза',
      },
      instructions: 'За час до сна',
      stockCount: 42,
      isActive: true,
      createdAt: addDays(today, -10),
    },
  ];

  const logs: Record<string, IntakeLog> = {};
  for (let offset = -6; offset <= -1; offset++) {
    const dKey = addDays(today, offset);
    const instances = getScheduledDosesForDate(medications, {}, dKey);
    instances.forEach((inst) => {
      // Realistic calm adherence history (one gentle missed evening 4 days ago)
      const isMissed = offset === -4 && inst.medication.id === 'med-magnesium';
      const [hh, mm] = inst.scheduledTime.split(':').map(Number);
      const jitter = Math.abs((offset * 7 + inst.medication.name.length) % 11);
      const actualMin = Math.min(59, mm + jitter);
      const actualTime = `${String(hh).padStart(2, '0')}:${String(actualMin).padStart(2, '0')}`;

      logs[inst.key] = {
        id: inst.key,
        medicationId: inst.medication.id,
        date: dKey,
        scheduledTime: inst.scheduledTime,
        doseTaken: inst.doseForSlot,
        unit: inst.medication.unit,
        status: isMissed ? 'skipped' : 'taken',
        actualTime: isMissed ? undefined : actualTime,
        note: isMissed ? 'Уснул раньше обычного' : undefined,
      };
    });
  }

  const checkIns: Record<string, DailyCheckIn> = {
    [addDays(today, -2)]: {
      date: addDays(today, -2),
      mood: 'steady',
      note: 'Спокойное утро, сон стал глубже',
    },
    [addDays(today, -1)]: {
      date: addDays(today, -1),
      mood: 'calm',
      note: 'Ровное состояние в течение дня, без побочных эффектов',
    },
  };

  return { medications, logs, checkIns };
}
