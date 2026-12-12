import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { DailyCheckIn, IntakeLog, Medication, ScheduledDoseInstance } from '../types';
import {
  formatDose,
  formatRussianDate,
  formatRussianDateWithWeekday,
  formatRussianMonthYear,
  formatTabletCount,
  getScheduledDosesForDate,
  getTitrationTransitionsForDate,
  toDateKey,
} from '../lib/schedule';
import { exportJournalCSV } from '../lib/storage';

interface JournalViewProps {
  medications: Medication[];
  logs: Record<string, IntakeLog>;
  checkIns: Record<string, DailyCheckIn>;
  showGramsEquivalent: boolean;
  onMarkTaken: (inst: ScheduledDoseInstance) => void;
  onUndoLog: (logId: string) => void;
}

const WEEKDAY_HEADERS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const MOOD_LABELS: Record<string, string> = {
  calm: 'Спокойно',
  steady: 'Ровно',
  tired: 'Сонливо',
  anxious: 'Тревожно',
};

export const JournalView: React.FC<JournalViewProps> = React.memo(({
  medications,
  logs,
  checkIns,
  showGramsEquivalent,
  onMarkTaken,
  onUndoLog,
}) => {
  const today = new Date();
  const todayKey = toDateKey(today);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDay, setSelectedDay] = useState(todayKey);
  const [statusFilter, setStatusFilter] = useState<'all' | 'taken' | 'skipped'>('all');
  const [medFilter, setMedFilter] = useState<string>('all');

  const medMap = useMemo(() => new Map(medications.map((m) => [m.id, m])), [medications]);

  // Build calendar cells (Mon-start week grid)
  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1, 12, 0, 0);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0, 12, 0, 0).getDate();
    // Convert JS Sunday=0 to Monday=0
    const startOffset = (firstDay.getDay() + 6) % 7;

    const cells: Array<{
      dateKey: string | null;
      dayNum?: number;
      adherence?: 'none' | 'all' | 'partial' | 'missed' | 'future';
      hasTransition?: boolean;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateKey: null });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dk = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const doses = getScheduledDosesForDate(medications, logs, dk);
      const transitions = getTitrationTransitionsForDate(medications, dk);

      let adherence: 'none' | 'all' | 'partial' | 'missed' | 'future' = 'none';
      if (doses.length > 0) {
        if (dk > todayKey) {
          adherence = 'future';
        } else {
          const taken = doses.filter((x) => x.log?.status === 'taken').length;
          const skipped = doses.filter((x) => x.log?.status === 'skipped').length;
          if (taken === doses.length) adherence = 'all';
          else if (taken > 0) adherence = 'partial';
          else if (skipped > 0 || dk < todayKey) adherence = 'missed';
        }
      }

      cells.push({
        dateKey: dk,
        dayNum: d,
        adherence,
        hasTransition: transitions.length > 0,
      });
    }

    return cells;
  }, [viewYear, viewMonth, medications, logs, todayKey]);

  const selectedDayDoses = useMemo(
    () => getScheduledDosesForDate(medications, logs, selectedDay),
    [medications, logs, selectedDay]
  );

  const selectedDayTransitions = useMemo(
    () => getTitrationTransitionsForDate(medications, selectedDay),
    [medications, selectedDay]
  );

  const selectedCheckIn = checkIns[selectedDay];

  // Chronological intake log entries
  const filteredLogs = useMemo(() => {
    return Object.values(logs)
      .filter((log) => {
        if (statusFilter !== 'all' && log.status !== statusFilter) return false;
        if (medFilter !== 'all' && log.medicationId !== medFilter) return false;
        return log.status === 'taken' || log.status === 'skipped';
      })
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        return cmp !== 0 ? cmp : b.scheduledTime.localeCompare(a.scheduledTime);
      });
  }, [logs, statusFilter, medFilter]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Summary metrics for visible history (single pass)
  const summaryStats = useMemo(() => {
    let total = 0;
    let taken = 0;
    for (const log of Object.values(logs)) {
      if (log.status === 'taken') {
        total += 1;
        taken += 1;
      } else if (log.status === 'skipped') {
        total += 1;
      }
    }
    const rate = total > 0 ? Math.round((taken / total) * 100) : 100;
    return { taken, total, rate };
  }, [logs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Календарь и журнал
          </h1>
          <p className="mt-1 text-sm text-white/78 tabular-nums">
            Отмечено {summaryStats.taken} из {summaryStats.total} приёмов ({summaryStats.rate}%) · дни повышения доз подсвечены стрелкой ↑
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            exportJournalCSV(medications, logs, checkIns, showGramsEquivalent)
          }
          className="min-h-[44px] px-4 py-2 rounded-2xl glass-tile text-xs font-semibold text-white flex items-center gap-2 leading-tight shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Отчёт для врача (CSV)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start">
        {/* LEFT: Monthly Calendar + Selected Day Detail */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-3xl glass-panel p-4 sm:p-6">
            {/* Month Switcher */}
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Предыдущий месяц"
                className="min-h-[44px] min-w-[44px] rounded-2xl glass-tile flex items-center justify-center text-white cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h2 className="text-base font-semibold text-white">
                {formatRussianMonthYear(viewYear, viewMonth)}
              </h2>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Следующий месяц"
                className="min-h-[44px] min-w-[44px] rounded-2xl glass-tile flex items-center justify-center text-white cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Weekday labels */}
            <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
              {WEEKDAY_HEADERS.map((wd) => (
                <span key={wd} className="text-[11px] font-medium text-white/62 py-1">
                  {wd}
                </span>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateKey) {
                  return <div key={`empty-${idx}`} className="h-11" />;
                }
                const isSelected = cell.dateKey === selectedDay;
                const isToday = cell.dateKey === todayKey;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDay(cell.dateKey!)}
                    className={`relative min-h-[46px] rounded-2xl flex flex-col items-center justify-center transition cursor-pointer ${
                      isSelected
                        ? 'bg-white text-[#1E2538] shadow-sm font-semibold'
                        : isToday
                        ? 'bg-white/24 text-white border border-white/40 font-semibold'
                        : cell.hasTransition
                        ? 'bg-[#FFE2BA]/22 text-white border border-[#FFE2BA]/35 hover:bg-[#FFE2BA]/32'
                        : 'bg-white/8 text-white/88 hover:bg-white/16'
                    }`}
                  >
                    <span className="text-xs tabular-nums">{cell.dayNum}</span>
                    <span className="h-3 flex items-center justify-center text-[10px] leading-none">
                      {cell.hasTransition ? (
                        <span className={isSelected ? 'text-[#C85A3F] font-bold' : 'text-[#FFD6A1] font-bold'}>
                          ↑
                        </span>
                      ) : cell.adherence === 'all' ? (
                        <span className={isSelected ? 'text-[#397A57]' : 'text-white/90'}>✓</span>
                      ) : cell.adherence === 'partial' ? (
                        <span className={isSelected ? 'text-[#A06B2B]' : 'text-[#FFE2B3]'}>◐</span>
                      ) : cell.adherence === 'missed' ? (
                        <span className={isSelected ? 'text-[#B44432]' : 'text-[#FFC4B5]'}>–</span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Quiet legend (unboxed text) */}
            <div className="mt-4 pt-3 border-t border-white/14 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/74">
              <span>✓ все приняты</span>
              <span>◐ частично</span>
              <span className="text-[#FFE4B5]">↑ повышение дозы по календарю</span>
            </div>
          </div>

          {/* Selected Day Breakdown */}
          <div className="rounded-3xl glass-panel p-5 space-y-3.5">
            <div>
              <h3 className="text-base font-semibold text-white capitalize">
                {formatRussianDateWithWeekday(selectedDay)}
              </h3>
              <p className="text-xs text-white/70 mt-0.5">
                {selectedDay > todayKey
                  ? 'Прогноз доз по текущему календарю титрации'
                  : 'Зафиксированные и плановые приёмы за день'}
              </p>
            </div>

            {selectedDayTransitions.length > 0 && (
              <div className="rounded-2xl bg-[#FFE5C2]/18 border border-[#FFE5C2]/34 px-4 py-3 text-xs text-[#FFF3DE] space-y-1">
                {selectedDayTransitions.map((tr) => (
                  <p key={tr.med.id} className="flex items-center gap-1.5 tabular-nums">
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      <strong>{tr.med.name}</strong>: смена дозы с{' '}
                      {formatDose(tr.fromDose, tr.med.unit, false)} на{' '}
                      <strong>{formatDose(tr.toDose, tr.med.unit, showGramsEquivalent)}</strong>
                    </span>
                  </p>
                ))}
              </div>
            )}

            {selectedDayDoses.length === 0 ? (
              <p className="text-sm text-white/72 py-2">На эту дату приёмов нет.</p>
            ) : (
              <ul className="divide-y divide-white/12">
                {selectedDayDoses.map((inst) => {
                  const isTaken = inst.log?.status === 'taken';
                  const isSkipped = inst.log?.status === 'skipped';
                  const tab = formatTabletCount(inst.doseForSlot, inst.medication.tabletStrength);
                  return (
                    <li
                      key={inst.key}
                      className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white leading-snug break-words">
                          <span className="font-mono tabular-nums mr-2 text-white/85">
                            {inst.scheduledTime}
                          </span>
                          {inst.medication.name}
                        </p>
                        <p className="text-xs text-white/76 mt-0.5 tabular-nums leading-snug">
                          {formatDose(inst.doseForSlot, inst.medication.unit, showGramsEquivalent)}
                          {tab ? ` · ${tab}` : ''}
                          {' · '}
                          {isTaken
                            ? `Выпито в ${inst.log?.actualTime ?? inst.scheduledTime}`
                            : isSkipped
                            ? 'Пропущено'
                            : selectedDay > todayKey
                            ? 'Запланировано'
                            : 'Не отмечено'}
                        </p>
                      </div>

                      {selectedDay <= todayKey && (
                        <button
                          type="button"
                          onClick={() =>
                            isTaken ? onUndoLog(inst.key) : onMarkTaken(inst)
                          }
                          aria-label={isTaken ? 'Отменить отметку' : 'Отметить принятым'}
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto transition ${
                            isTaken
                              ? 'bg-white/14 text-white/85 hover:bg-white/24'
                              : 'bg-white text-[#1E2538] hover:bg-white/90'
                          }`}
                        >
                          {isTaken ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                              <span>Сбросить</span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>Принято</span>
                            </>
                          )}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {selectedCheckIn && (
              <div className="pt-3 border-t border-white/14 text-xs text-white/82">
                <span className="font-semibold text-white">
                  Самочувствие: {MOOD_LABELS[selectedCheckIn.mood] ?? selectedCheckIn.mood}
                </span>
                {selectedCheckIn.note && (
                  <p className="mt-1 text-white/76">{selectedCheckIn.note}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Chronological Intake Journal */}
        <div className="lg:col-span-6 rounded-3xl glass-panel p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-semibold text-white">
              Журнал приёма
            </h2>

            {/* Functional segmented filter tabs */}
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white/12 self-start max-w-full">
              {(
                [
                  ['all', 'Все'],
                  ['taken', 'Принято'],
                  ['skipped', 'Пропуски'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    statusFilter === val
                      ? 'bg-white text-[#1E2538]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Medication filter dropdown */}
          {medications.length > 1 && (
            <div>
              <select
                aria-label="Фильтр по препарату"
                value={medFilter}
                onChange={(e) => setMedFilter(e.target.value)}
                className="w-full sm:w-auto min-h-[42px] rounded-2xl bg-white/14 border border-white/22 px-3.5 text-xs font-medium text-white focus:outline-none"
              >
                <option value="all" className="text-[#1D2436]">
                  Все препараты
                </option>
                {medications.map((m) => (
                  <option key={m.id} value={m.id} className="text-[#1D2436]">
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {filteredLogs.length === 0 ? (
            <p className="py-10 text-center text-sm text-white/74">
              Записей по выбранному фильтру пока нет.
            </p>
          ) : (
            <ul className="divide-y divide-white/12 max-h-[540px] overflow-y-auto pr-1">
              {filteredLogs.map((log) => {
                const med = medMap.get(log.medicationId);
                const isTaken = log.status === 'taken';
                return (
                  <li key={log.id} className="py-3.5 first:pt-1 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isTaken
                            ? 'bg-white/22 text-white'
                            : 'bg-[#D96A55]/30 text-[#FFD8CC]'
                        }`}
                      >
                        {isTaken ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <SkipForward className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {med?.name ?? 'Препарат'}
                          <span className="ml-2 font-normal text-white/82 tabular-nums">
                            {formatDose(log.doseTaken, log.unit, showGramsEquivalent)}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-white/72 tabular-nums">
                          {formatRussianDate(log.date)} · план {log.scheduledTime}
                          {isTaken && log.actualTime ? ` · выпито в ${log.actualTime}` : ''}
                          {!isTaken ? ' · пропущено' : ''}
                        </p>
                        {log.note && (
                          <p className="mt-1 text-xs text-white/68">{log.note}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onUndoLog(log.id)}
                      aria-label="Удалить запись из журнала"
                      title="Удалить запись"
                      className="min-h-[40px] min-w-[40px] rounded-xl text-white/60 hover:text-white hover:bg-white/12 flex items-center justify-center shrink-0 cursor-pointer transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
});
