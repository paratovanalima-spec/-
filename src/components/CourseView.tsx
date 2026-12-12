import React from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  Edit3,
  Lock,
  Pause,
  Play,
  Plus,
  Unlock,
} from 'lucide-react';
import { Medication } from '../types';
import {
  formatDose,
  formatRussianDate,
  formatTabletCount,
  getSortedSteps,
  pluralDays,
  resolveMedicationDoseForDate,
  toDateKey,
} from '../lib/schedule';

interface CourseViewProps {
  medications: Medication[];
  showGramsEquivalent: boolean;
  onAddMedication: () => void;
  onEditMedication: (med: Medication) => void;
  onOpenLockDose: (med: Medication, currentDose: number) => void;
  onExtendStep: (medId: string, extraDays: number) => void;
  onToggleActive: (medId: string) => void;
  onAdjustStock: (medId: string, delta: number) => void;
}

export const CourseView: React.FC<CourseViewProps> = React.memo(({
  medications,
  showGramsEquivalent,
  onAddMedication,
  onEditMedication,
  onOpenLockDose,
  onExtendStep,
  onToggleActive,
  onAdjustStock,
}) => {
  const todayKey = toDateKey(new Date());

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Курс и титрация
          </h1>
          <p className="mt-1 text-sm text-white/78">
            Дозировки обновляются автоматически по календарю. В любой день дозу можно удержать или зафиксировать.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddMedication}
          className="min-h-[46px] px-5 rounded-2xl bg-white text-[#1E2538] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-white/92 active:scale-[0.99] transition cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Добавить препарат</span>
        </button>
      </div>

      {medications.length === 0 ? (
        <div className="rounded-3xl glass-panel p-10 text-center space-y-3">
          <p className="text-base font-medium text-white">Список препаратов пуст</p>
          <p className="text-sm text-white/74 max-w-md mx-auto">
            Добавьте препараты и укажите даты увеличения доз — приложение само обновит расписание на каждый день.
          </p>
          <button
            type="button"
            onClick={onAddMedication}
            className="mt-2 min-h-[46px] px-6 rounded-2xl bg-white text-[#1E2538] text-sm font-semibold hover:bg-white/92 transition cursor-pointer"
          >
            Создать первый курс
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {medications.map((med) => {
            const resolved = resolveMedicationDoseForDate(med, todayKey);
            const currentDaily = resolved?.dailyDose ?? med.fixedDailyDose;
            const perSlot = currentDaily / Math.max(1, med.times.length);
            const tabCount = formatTabletCount(perSlot, med.tabletStrength);
            const sortedSteps = getSortedSteps(med);
            const isLocked = Boolean(med.doseLock?.isLocked);

            return (
              <article
                key={med.id}
                className={`rounded-3xl glass-panel p-5 sm:p-6 flex flex-col justify-between gap-5 ${
                  !med.isActive ? 'opacity-68' : ''
                }`}
              >
                <div className="space-y-4">
                  {/* Top medication identity */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <h2 className="text-xl font-semibold text-white">{med.name}</h2>
                        <span className="text-xs text-white/70">
                          {med.category}
                          {!med.isActive ? ' · На паузе' : ''}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm text-white/88 tabular-nums">
                        Сейчас: <strong className="font-semibold">{formatDose(currentDaily, med.unit, showGramsEquivalent)}</strong>
                        {tabCount ? ` · ${tabCount}` : ''}
                        {' · '}
                        <span className="font-mono text-white/82">
                          {med.times.join(', ')}
                        </span>
                      </p>

                      {med.instructions && (
                        <p className="mt-1 text-xs text-white/66">{med.instructions}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditMedication(med)}
                      aria-label={`Изменить ${med.name}`}
                      className="min-h-[44px] min-w-[44px] rounded-2xl glass-tile flex items-center justify-center text-white shrink-0 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Lock status notice */}
                  {isLocked && med.doseLock && (
                    <div className="rounded-2xl bg-[#FFE5C2]/18 border border-[#FFE5C2]/34 px-4 py-3 text-xs text-[#FFF3DE] space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Lock className="w-3.5 h-3.5" />
                        <span className="tabular-nums">
                          Доза зафиксирована · {formatDose(med.doseLock.lockedDose, med.unit, showGramsEquivalent)} с{' '}
                          {formatRussianDate(med.doseLock.lockedAt)}
                        </span>
                      </div>
                      {med.doseLock.note && (
                        <p className="text-white/82">{med.doseLock.note}</p>
                      )}
                    </div>
                  )}

                  {/* Titration timeline */}
                  {med.scheduleMode === 'titration' && sortedSteps.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-white/76">
                        <span className="font-medium">Календарь увеличения доз</span>
                        {!isLocked &&
                          resolved?.nextStepDate &&
                          resolved.nextStepDose !== undefined &&
                          resolved.daysUntilNextStep !== undefined && (
                            <span className="text-[#FFE4B5] font-medium tabular-nums inline-flex items-center gap-1">
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                              {formatDose(resolved.nextStepDose, med.unit, false)} через{' '}
                              {pluralDays(resolved.daysUntilNextStep)}
                            </span>
                          )}
                      </div>

                      <ol className="space-y-2">
                        {sortedSteps.map((step, idx) => {
                          const isCurrent =
                            !isLocked && resolved?.stepIndex === idx && med.isActive;
                          const isPast =
                            !isLocked &&
                            resolved !== null &&
                            resolved.stepIndex > idx;
                          const stepTab = formatTabletCount(
                            step.dailyDose / Math.max(1, med.times.length),
                            med.tabletStrength
                          );

                          return (
                            <li
                              key={step.id}
                              className={`rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 text-xs transition ${
                                isCurrent
                                  ? 'bg-white/24 border border-white/38 text-white'
                                  : isPast
                                  ? 'bg-white/8 text-white/58'
                                  : 'bg-white/10 text-white/84'
                              }`}
                            >
                              <div className="min-w-0 leading-snug">
                                <span className="font-semibold tabular-nums">
                                  {formatDose(step.dailyDose, med.unit, false)}
                                </span>
                                {stepTab && (
                                  <span className="text-white/70 ml-1.5">({stepTab})</span>
                                )}
                                {isCurrent && (
                                  <span className="ml-1.5 text-[#FFE5BA] font-semibold">
                                    · Сейчас
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-[11px] tabular-nums shrink-0 opacity-85">
                                {step.endDate
                                  ? `${formatRussianDate(step.startDate)} — ${formatRussianDate(step.endDate)}`
                                  : `С ${formatRussianDate(step.startDate)}`}
                              </span>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}

                  {/* Inventory / Stock bar */}
                  {med.stockCount !== undefined && (
                    <div className="pt-2.5 border-t border-white/14 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                      <span className="text-white/78 tabular-nums leading-snug">
                        Остаток:{' '}
                        <strong
                          className={
                            med.stockCount <= 5 ? 'text-[#FFD0BA] font-semibold' : 'text-white font-semibold'
                          }
                        >
                          {med.stockCount} шт.
                        </strong>
                        {med.stockCount <= 5 && ' · Пора пополнить'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onAdjustStock(med.id, -1)}
                          aria-label="Уменьшить остаток на 1"
                          className="min-h-[38px] min-w-[38px] px-2 rounded-xl bg-white/12 hover:bg-white/22 text-white font-mono cursor-pointer"
                        >
                          −1
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustStock(med.id, 14)}
                          aria-label="Пополнить запас на 14"
                          className="min-h-[38px] px-3 rounded-xl bg-white/16 hover:bg-white/26 text-white font-mono cursor-pointer whitespace-nowrap"
                        >
                          +14
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Action controls */}
                <div className="pt-3 border-t border-white/14 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenLockDose(med, currentDaily)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-semibold flex items-center gap-1.5 leading-tight transition cursor-pointer ${
                      isLocked
                        ? 'bg-white text-[#1E2538] hover:bg-white/90'
                        : 'glass-tile text-white'
                    }`}
                  >
                    {isLocked ? (
                      <>
                        <Unlock className="w-3.5 h-3.5 shrink-0" />
                        <span>Фиксация</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>Зафиксировать дозу</span>
                      </>
                    )}
                  </button>

                  {med.scheduleMode === 'titration' && !isLocked && resolved?.nextStepDate && (
                    <button
                      type="button"
                      onClick={() => onExtendStep(med.id, 7)}
                      className="min-h-[44px] px-3.5 py-2 rounded-2xl glass-tile text-xs font-medium text-white flex items-center gap-1.5 leading-tight cursor-pointer"
                    >
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                      <span>Удержать +7 дн.</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleActive(med.id)}
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/10 hover:bg-white/18 text-xs font-medium text-white/85 flex items-center gap-1.5 leading-tight transition cursor-pointer sm:ml-auto"
                  >
                    {med.isActive ? (
                      <>
                        <Pause className="w-3.5 h-3.5 shrink-0" />
                        <span>Пауза</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 shrink-0" />
                        <span>Возобновить</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
});
