import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Clock,
  Lock,
  Plus,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DailyCheckIn,
  IntakeLog,
  Medication,
  MoodState,
  ScheduledDoseInstance,
} from '../types';
import {
  addDays,
  formatDose,
  formatRussianDate,
  formatRussianDateWithWeekday,
  formatTabletCount,
  getScheduledDosesForDate,
  getTitrationTransitionsForDate,
  getWeekdayShort,
  pluralDays,
  timeToMinutes,
  toDateKey,
  toTimeHHMM,
} from '../lib/schedule';

interface TodayViewProps {
  medications: Medication[];
  logs: Record<string, IntakeLog>;
  checkIns: Record<string, DailyCheckIn>;
  selectedDate: string;
  now: Date;
  showGramsEquivalent: boolean;
  snoozeMinutes: number;
  onSelectDate: (dateKey: string) => void;
  onMarkTaken: (inst: ScheduledDoseInstance, note?: string) => void;
  onMarkSkipped: (inst: ScheduledDoseInstance, note?: string) => void;
  onSnooze: (inst: ScheduledDoseInstance) => void;
  onUndoLog: (logId: string) => void;
  onOpenLockDose: (med: Medication, currentDose: number) => void;
  onSaveCheckIn: (dateKey: string, mood: MoodState, note: string) => void;
  onAddMedication: () => void;
  onGoToCourse: () => void;
}

const MOOD_OPTIONS: Array<{ value: MoodState; label: string }> = [
  { value: 'calm', label: 'Спокойно' },
  { value: 'steady', label: 'Ровно' },
  { value: 'tired', label: 'Сонливо' },
  { value: 'anxious', label: 'Тревожно' },
];

export const TodayView: React.FC<TodayViewProps> = React.memo(({
  medications,
  logs,
  checkIns,
  selectedDate,
  now,
  showGramsEquivalent,
  snoozeMinutes,
  onSelectDate,
  onMarkTaken,
  onMarkSkipped,
  onSnooze,
  onUndoLog,
  onOpenLockDose,
  onSaveCheckIn,
  onAddMedication,
  onGoToCourse,
}) => {
  const todayKey = toDateKey(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const isToday = selectedDate === todayKey;
  const isFutureDate = selectedDate > todayKey;

  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [skipNoteDraft, setSkipNoteDraft] = useState('');
  const [checkInNote, setCheckInNote] = useState(() => checkIns[selectedDate]?.note ?? '');
  const [checkInMood, setCheckInMood] = useState<MoodState>(
    () => checkIns[selectedDate]?.mood ?? 'calm'
  );
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync check-in draft when switching selectedDate
  React.useEffect(() => {
    setCheckInNote(checkIns[selectedDate]?.note ?? '');
    setCheckInMood(checkIns[selectedDate]?.mood ?? 'calm');
    setSavedNotice(false);
  }, [selectedDate, checkIns]);

  const scheduledForDate = useMemo(
    () => getScheduledDosesForDate(medications, logs, selectedDate),
    [medications, logs, selectedDate]
  );

  // Compute 14-day adherence rhythm bars (independent of selectedDate so date clicks are instant)
  const rhythmBars = useMemo(() => {
    const bars: Array<{ dateKey: string; ratio: number }> = [];
    for (let i = -13; i <= 0; i++) {
      const dk = addDays(todayKey, i);
      const dayDoses = getScheduledDosesForDate(medications, logs, dk);
      if (dayDoses.length === 0) {
        bars.push({ dateKey: dk, ratio: 0.18 });
      } else {
        const taken = dayDoses.filter((d) => d.log?.status === 'taken').length;
        bars.push({
          dateKey: dk,
          ratio: Math.max(0.2, taken / dayDoses.length),
        });
      }
    }
    return bars;
  }, [medications, logs, todayKey]);

  // Horizontal date scroller: 3 days back to 9 days ahead
  const dateStrip = useMemo(() => {
    const arr: Array<{
      dateKey: string;
      dayNum: number;
      weekday: string;
      hasTransition: boolean;
      allDone: boolean;
    }> = [];
    for (let offset = -3; offset <= 9; offset++) {
      const dk = addDays(todayKey, offset);
      const dayDoses = getScheduledDosesForDate(medications, logs, dk);
      const allDone =
        dayDoses.length > 0 && dayDoses.every((d) => d.log?.status === 'taken');
      const transitions = getTitrationTransitionsForDate(medications, dk);
      arr.push({
        dateKey: dk,
        dayNum: Number(dk.slice(8, 10)),
        weekday: getWeekdayShort(dk),
        hasTransition: transitions.length > 0,
        allDone,
      });
    }
    return arr;
  }, [medications, logs, todayKey]);

  const takenCount = scheduledForDate.filter((d) => d.log?.status === 'taken').length;
  const totalCount = scheduledForDate.length;

  // Next pending dose for focal hero anchor
  const nextPending = useMemo(() => {
    return scheduledForDate.find(
      (d) => !d.log || d.log.status === 'snoozed'
    );
  }, [scheduledForDate]);

  const countdownLabel = useMemo(() => {
    if (!nextPending) return null;
    if (!isToday) {
      return isFutureDate
        ? `План на ${formatRussianDate(selectedDate)}`
        : `Запись за ${formatRussianDate(selectedDate)}`;
    }
    const targetTime =
      nextPending.log?.status === 'snoozed' && nextPending.log.snoozedUntil
        ? nextPending.log.snoozedUntil
        : nextPending.scheduledTime;
    const diff = timeToMinutes(targetTime) - currentMinutes;
    if (diff <= 0) {
      const late = Math.abs(diff);
      return late < 5 ? 'Пора принять сейчас' : `Напоминание · прошло ${late} мин`;
    }
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    if (h === 0) return `Через ${m} мин`;
    return `Через ${h} ч ${m} мин`;
  }, [nextPending, isToday, isFutureDate, selectedDate, currentMinutes]);

  const handleCheckInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCheckIn(selectedDate, checkInMood, checkInNote.trim());
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start">
      {/* LEFT / PRIMARY COLUMN: Serene Ethereal Companion Hero (inspired by uploaded artwork & frosted UI) */}
      <section className="lg:col-span-5 space-y-5">
        <div className="relative overflow-hidden rounded-[2rem] glass-panel-warm min-h-[370px] sm:min-h-[420px] flex flex-col justify-between p-5 sm:p-6">
          {/* Embedded serene luminous cat artwork from user attachment */}
          <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
            <img
              src="/assets/aistudio/image_b4da98b9.png"
              alt="Тёплая светящаяся иллюстрация спокойствия"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-72 scale-[1.03]"
            />
            {/* Measured contrast scrim so white text is crisp >= 4.5:1 across all luminance zones */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(64, 78, 114, 0.54) 0%, rgba(74, 88, 122, 0.22) 38%, rgba(44, 58, 86, 0.62) 78%, rgba(32, 44, 68, 0.78) 100%)',
              }}
            />
          </div>

          {/* Top hero header: Two-tone stacked editorial title + subtle 14-day rhythm bar strip */}
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-[1.45rem] sm:text-[1.8rem] font-semibold leading-[1.2] tracking-tight text-white">
                {isToday ? 'Личный приём' : formatRussianDate(selectedDate)}
              </h1>
              <p className="mt-0.5 text-base sm:text-xl font-medium leading-[1.2] tracking-tight text-white/68">
                {totalCount === 0
                  ? 'Свободный день'
                  : takenCount === totalCount
                  ? 'Спокойный день'
                  : `${takenCount} из ${totalCount} принято`}
              </p>
            </div>

            {/* Subtle 14-day adherence rhythm bars (inspired by reference equalizer visual) */}
            <div
              aria-label="Ритм приёма за 14 дней"
              className="flex items-end gap-[2.5px] h-10 pt-1 shrink-0"
            >
              {rhythmBars.map((bar) => {
                const isSelected = bar.dateKey === selectedDate;
                return (
                  <button
                    key={bar.dateKey}
                    type="button"
                    onClick={() => onSelectDate(bar.dateKey)}
                    title={formatRussianDate(bar.dateKey)}
                    className="group flex items-end h-full px-[1px] cursor-pointer"
                  >
                    <span
                      className={`block w-[3px] rounded-full transition-colors duration-150 ${
                        isSelected
                          ? 'bg-[#FFE4B5]'
                          : bar.ratio >= 0.99
                          ? 'bg-white/90'
                          : 'bg-white/42 group-hover:bg-white/75'
                      }`}
                      style={{ height: `${Math.round(bar.ratio * 34)}px` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom focal anchor inside hero: Next Dose + Tactile Frosted Glass Action Tiles */}
          <div className="relative z-10 mt-14 space-y-3.5">
            {nextPending ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white/82 leading-snug">
                      {countdownLabel}
                    </p>
                    <p className="mt-0.5 text-lg sm:text-xl font-semibold text-white tracking-tight break-words">
                      {nextPending.medication.name}
                    </p>
                    <p className="mt-0.5 text-xs sm:text-sm text-white/86 tabular-nums leading-snug">
                      {formatDose(
                        nextPending.doseForSlot,
                        nextPending.medication.unit,
                        showGramsEquivalent
                      )}
                      {formatTabletCount(
                        nextPending.doseForSlot,
                        nextPending.medication.tabletStrength
                      )
                        ? ` · ${formatTabletCount(
                            nextPending.doseForSlot,
                            nextPending.medication.tabletStrength
                          )}`
                        : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-xl sm:text-2xl font-medium text-white tabular-nums">
                      {nextPending.log?.status === 'snoozed' && nextPending.log.snoozedUntil
                        ? nextPending.log.snoozedUntil
                        : nextPending.scheduledTime}
                    </span>
                    <p className="text-[11px] text-white/72 mt-0.5">
                      {nextPending.isLocked
                        ? 'Зафиксировано'
                        : nextPending.totalSteps > 0
                        ? `Этап ${nextPending.stepIndex + 1}/${nextPending.totalSteps}`
                        : 'Постоянная'}
                    </p>
                  </div>
                </div>

                {/* Tactile 3-tile glass control row inspired directly by image_0968af36.png */}
                <div className="grid grid-cols-12 gap-2">
                  <button
                    type="button"
                    disabled={isFutureDate}
                    onClick={() => onMarkTaken(nextPending)}
                    className="col-span-6 min-h-[56px] px-2.5 py-2 rounded-2xl bg-white/88 text-[#1E2538] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 text-center leading-tight hover:bg-white active:scale-[0.985] transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm"
                  >
                    <Check className="w-4 h-4 stroke-[2.4] shrink-0" />
                    <span>{isFutureDate ? 'Будущий день' : 'Принять'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isFutureDate}
                    onClick={() => onSnooze(nextPending)}
                    className="col-span-3 min-h-[56px] px-1.5 py-2 rounded-2xl glass-tile text-white text-[11px] font-medium flex flex-col items-center justify-center gap-1 leading-tight disabled:opacity-45 cursor-pointer"
                  >
                    <Clock className="w-4 h-4 shrink-0" />
                    <span className="tabular-nums">+{snoozeMinutes}м</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenLockDose(nextPending.medication, nextPending.dailyDose)
                    }
                    className="col-span-3 min-h-[56px] px-1.5 py-2 rounded-2xl glass-tile text-white text-[11px] font-medium flex flex-col items-center justify-center gap-1 leading-tight cursor-pointer"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Фикс</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-medium text-white/80">
                    {formatRussianDateWithWeekday(selectedDate)}
                  </p>
                  <p className="mt-1 text-lg sm:text-xl font-semibold text-white leading-snug">
                    {totalCount > 0
                      ? 'Все приёмы на этот день отмечены'
                      : 'На выбранный день приёмов нет'}
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-white/78 leading-relaxed">
                    {totalCount > 0
                      ? 'Можно спокойно отдыхать — график титрации обновляется сам.'
                      : 'Добавьте препарат или откройте раздел курса, чтобы настроить график.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onGoToCourse}
                    className="min-h-[48px] px-3 py-2 rounded-2xl glass-tile text-white text-xs sm:text-sm font-medium flex items-center justify-center gap-2 text-center leading-tight cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4 shrink-0" />
                    <span>График доз</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAddMedication}
                    className="min-h-[48px] px-3 py-2 rounded-2xl bg-white/86 text-[#1E2538] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 text-center leading-tight hover:bg-white transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Препарат</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Gentle daily check-in bar inspired by the bottom frosted input in image_0968af36.png */}
        <form
          onSubmit={handleCheckInSubmit}
          className="rounded-3xl glass-panel p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-white">
              Самочувствие · {isToday ? 'сегодня' : formatRussianDate(selectedDate)}
            </span>
            {savedNotice && (
              <span className="text-xs text-[#FFE5BA] font-medium">Сохранено в журнал</span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {MOOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setCheckInMood(opt.value);
                  onSaveCheckIn(selectedDate, opt.value, checkInNote.trim());
                }}
                className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-medium text-center leading-tight transition cursor-pointer ${
                  checkInMood === opt.value
                    ? 'bg-white text-[#1E2538] font-semibold'
                    : 'bg-white/12 text-white/85 hover:bg-white/20'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={checkInNote}
              onChange={(e) => setCheckInNote(e.target.value)}
              placeholder="Короткая заметка о сне или состоянии..."
              className="min-w-0 flex-1 min-h-[44px] rounded-2xl bg-white/16 border border-white/22 px-4 text-xs sm:text-sm text-white placeholder:text-white/62 focus:outline-none focus:bg-white/24"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/24 border border-white/28 text-xs font-semibold text-white hover:bg-white/34 transition cursor-pointer shrink-0"
            >
              Записать
            </button>
          </div>
        </form>
      </section>

      {/* RIGHT / SCHEDULE COLUMN: Horizontal Date Scroller + Today's Dose List */}
      <section className="lg:col-span-7 space-y-5">
        {/* Horizontal Date Scroller */}
        <div className="rounded-3xl glass-panel p-3.5 sm:p-4">
          <div className="flex items-center justify-between px-1 mb-2.5">
            <span className="text-xs font-medium text-white/80 capitalize">
              {formatRussianDateWithWeekday(selectedDate)}
            </span>
            {!isToday && (
              <button
                type="button"
                onClick={() => onSelectDate(todayKey)}
                className="text-xs font-semibold text-[#FFE5BA] hover:text-white transition cursor-pointer whitespace-nowrap"
              >
                Вернуться к сегодня
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {dateStrip.map((item) => {
              const active = item.dateKey === selectedDate;
              const isCurrentDay = item.dateKey === todayKey;
              return (
                <button
                  key={item.dateKey}
                  type="button"
                  onClick={() => onSelectDate(item.dateKey)}
                  className={`relative flex flex-col items-center justify-center min-w-[48px] min-h-[60px] px-2.5 py-2 rounded-2xl transition cursor-pointer shrink-0 ${
                    active
                      ? 'bg-white text-[#1E2538] shadow-sm'
                      : isCurrentDay
                      ? 'bg-white/22 text-white border border-white/35'
                      : 'bg-white/8 text-white/85 hover:bg-white/16'
                  }`}
                >
                  <span
                    className={`text-[11px] font-medium ${
                      active ? 'text-[#5C6882]' : 'text-white/68'
                    }`}
                  >
                    {item.weekday}
                  </span>
                  <span className="mt-0.5 text-sm font-semibold tabular-nums">
                    {item.dayNum}
                  </span>
                  {item.hasTransition ? (
                    <span
                      title="День изменения дозировки"
                      className={`mt-0.5 text-[10px] leading-none font-semibold ${
                        active ? 'text-[#C85A3F]' : 'text-[#FFD6A1]'
                      }`}
                    >
                      ↑
                    </span>
                  ) : item.allDone ? (
                    <span
                      title="Все приёмы выполнены"
                      className={`mt-0.5 text-[10px] leading-none ${
                        active ? 'text-[#397A57]' : 'text-white/80'
                      }`}
                    >
                      ✓
                    </span>
                  ) : (
                    <span className="mt-0.5 h-[10px]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scheduled Medications List */}
        <div className="rounded-3xl glass-panel p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/16">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-white">
                {isFutureDate ? 'Запланированные дозы' : 'Расписание приёма'}
              </h2>
              <p className="text-xs text-white/74 mt-0.5 tabular-nums leading-snug">
                {totalCount > 0
                  ? `${takenCount} из ${totalCount} выполнено · время и доза по календарю`
                  : 'Нет активных препаратов на эту дату'}
              </p>
            </div>
            <button
              type="button"
              onClick={onAddMedication}
              className="min-h-[42px] px-3.5 py-2 rounded-2xl glass-tile text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Добавить</span>
            </button>
          </div>

          {scheduledForDate.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-white/82">
                На этот день пока нет назначенных приёмов.
              </p>
              <button
                type="button"
                onClick={onAddMedication}
                className="min-h-[44px] px-5 rounded-2xl bg-white text-[#1E2538] text-sm font-semibold hover:bg-white/92 transition cursor-pointer"
              >
                Добавить первый препарат
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-white/14">
              {scheduledForDate.map((inst) => {
                const status = inst.log?.status;
                const isTaken = status === 'taken';
                const isSkipped = status === 'skipped';
                const isSnoozed = status === 'snoozed';
                const tabCount = formatTabletCount(
                  inst.doseForSlot,
                  inst.medication.tabletStrength
                );
                const isExpanded = expandedKey === inst.key;

                return (
                  <li key={inst.key} className="py-4 first:pt-4 last:pb-1">
                    <div className="flex items-start justify-between gap-3">
                      {/* Left: Time + Medication info */}
                      <div className="flex items-start gap-3.5 min-w-0">
                        <button
                          type="button"
                          disabled={isFutureDate}
                          onClick={() => {
                            if (isTaken) {
                              onUndoLog(inst.key);
                            } else {
                              onMarkTaken(inst);
                            }
                          }}
                          aria-label={
                            isTaken
                              ? `Отменить приём ${inst.medication.name}`
                              : `Отметить приём ${inst.medication.name}`
                          }
                          className={`mt-0.5 min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            isTaken
                              ? 'bg-white text-[#23334F] shadow-sm'
                              : isSkipped
                              ? 'bg-white/12 text-white/60 border border-white/20'
                              : 'bg-white/18 text-white border border-white/32 hover:bg-white/28'
                          }`}
                        >
                          {isTaken ? (
                            <Check className="w-5 h-5 stroke-[2.5]" />
                          ) : isSkipped ? (
                            <SkipForward className="w-4 h-4" />
                          ) : (
                            <span className="font-mono text-xs font-semibold tabular-nums">
                              {inst.scheduledTime.slice(0, 2)}
                            </span>
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex items-baseline flex-wrap gap-x-2.5 gap-y-0.5">
                            <span className="font-mono text-sm font-semibold text-white/92 tabular-nums">
                              {inst.scheduledTime}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedKey(isExpanded ? null : inst.key)
                              }
                              className={`text-base font-semibold text-left transition cursor-pointer ${
                                isTaken
                                  ? 'text-white/74 line-through decoration-white/45'
                                  : 'text-white hover:text-[#FFE8C2]'
                              }`}
                            >
                              {inst.medication.name}
                            </button>
                          </div>

                          {/* Clean unboxed metadata with typographic separators */}
                          <p className="mt-1 text-sm text-white/88 tabular-nums">
                            <span>
                              {formatDose(
                                inst.doseForSlot,
                                inst.medication.unit,
                                showGramsEquivalent
                              )}
                            </span>
                            {tabCount && (
                              <>
                                <span className="mx-1.5 text-white/45" aria-hidden="true">·</span>
                                <span>{tabCount}</span>
                              </>
                            )}
                            {inst.slotsPerDay > 1 && (
                              <>
                                <span className="mx-1.5 text-white/45" aria-hidden="true">·</span>
                                <span className="text-white/74">
                                  в сутки {formatDose(inst.dailyDose, inst.medication.unit, false)}
                                </span>
                              </>
                            )}
                          </p>

                          {/* Status & titration calendar info line */}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/74">
                            {isTaken && inst.log?.actualTime && (
                              <span className="text-[#E6F8EA] font-medium tabular-nums">
                                Выпито в {inst.log.actualTime}
                              </span>
                            )}
                            {isSkipped && (
                              <span className="text-[#FFD6C9] font-medium">
                                Пропущено{inst.log?.note ? ` · ${inst.log.note}` : ''}
                              </span>
                            )}
                            {isSnoozed && inst.log?.snoozedUntil && (
                              <span className="text-[#FFE7B8] font-medium tabular-nums">
                                Отложено до {inst.log.snoozedUntil}
                              </span>
                            )}
                            {!status && (
                              <span>{isFutureDate ? 'Запланировано' : 'Ожидает приёма'}</span>
                            )}

                            <span className="text-white/40" aria-hidden="true">·</span>

                            {inst.isLocked ? (
                              <span className="inline-flex items-center gap-1 text-[#FFE7B8]">
                                <Lock className="w-3 h-3" />
                                Доза зафиксирована
                              </span>
                            ) : inst.nextStepDate && inst.nextStepDose !== undefined && inst.daysUntilNextStep !== undefined ? (
                              <span className="inline-flex items-center gap-1 text-white/82 tabular-nums">
                                <ArrowUpRight className="w-3.5 h-3.5 text-[#FFD29B]" />
                                До {formatDose(inst.nextStepDose, inst.medication.unit, false)} через{' '}
                                {pluralDays(inst.daysUntilNextStep)}
                              </span>
                            ) : inst.totalSteps > 0 ? (
                              <span>Целевая доза достигнута</span>
                            ) : (
                              <span>Постоянная доза</span>
                            )}
                          </div>

                          {/* Step transition day callout (clean translucent strip, no thick left border) */}
                          {inst.isStepTransitionDay && inst.previousDayDailyDose !== undefined && (
                            <div className="mt-2.5 rounded-xl bg-[#FFE5C2]/18 border border-[#FFE5C2]/32 px-3 py-2 text-xs text-[#FFF3DE] tabular-nums">
                              Сегодня доза обновилась по календарю: было{' '}
                              {formatDose(inst.previousDayDailyDose, inst.medication.unit, false)} → стало{' '}
                              <strong className="font-semibold">
                                {formatDose(inst.dailyDose, inst.medication.unit, false)}
                              </strong>
                            </div>
                          )}

                          {inst.medication.instructions && (
                            <p className="mt-1 text-xs text-white/62">
                              {inst.medication.instructions}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right quick action */}
                      <div className="shrink-0 flex items-center gap-1 self-start">
                        {!isFutureDate && !isTaken && (
                          <button
                            type="button"
                            onClick={() => onMarkTaken(inst)}
                            className="min-h-[42px] px-3 py-2 rounded-2xl bg-white/88 text-[#1E2538] text-xs font-semibold hover:bg-white transition cursor-pointer whitespace-nowrap"
                          >
                            Выпить
                          </button>
                        )}
                        {!isFutureDate && (isTaken || isSkipped) && (
                          <button
                            type="button"
                            onClick={() => onUndoLog(inst.key)}
                            aria-label="Сбросить отметку"
                            title="Сбросить отметку"
                            className="min-h-[42px] min-w-[42px] rounded-2xl bg-white/12 text-white/80 hover:bg-white/22 flex items-center justify-center transition cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expandable secondary actions */}
                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-white/12 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {!isFutureDate && !isTaken && (
                            <button
                              type="button"
                              onClick={() => {
                                onSnooze(inst);
                                setExpandedKey(null);
                              }}
                              className="min-h-[40px] px-3 py-2 rounded-xl bg-white/15 text-xs font-medium text-white hover:bg-white/24 transition cursor-pointer leading-tight"
                            >
                              Отложить на {snoozeMinutes} мин
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onOpenLockDose(inst.medication, inst.dailyDose);
                              setExpandedKey(null);
                            }}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-white/15 text-xs font-medium text-white hover:bg-white/24 transition cursor-pointer leading-tight"
                          >
                            {inst.isLocked ? 'Изменить фиксацию' : 'Зафиксировать эту дозу'}
                          </button>
                        </div>

                        {!isFutureDate && !isTaken && (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={skipNoteDraft}
                              onChange={(e) => setSkipNoteDraft(e.target.value)}
                              placeholder="Причина пропуска (необяз.)"
                              className="min-w-0 flex-1 min-h-[40px] rounded-xl bg-white/14 border border-white/20 px-3 text-xs text-white placeholder:text-white/58 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onMarkSkipped(inst, skipNoteDraft.trim() || undefined);
                                setSkipNoteDraft('');
                                setExpandedKey(null);
                              }}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#D96A55]/35 border border-[#FFB8A8]/35 text-xs font-medium text-white hover:bg-[#D96A55]/50 transition cursor-pointer shrink-0"
                            >
                              Пропустить
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Quiet live timestamp footer */}
          {isToday && (
            <div className="mt-4 pt-3 border-t border-white/12 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-white/66 tabular-nums leading-snug">
              <span>Текущее время · {toTimeHHMM(now)}</span>
              <span>Нажмите на название препарата для доп. действий</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
});
