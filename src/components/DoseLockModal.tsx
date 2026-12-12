import React, { useEffect, useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import { Medication } from '../types';
import { formatDose, formatRussianDate, toDateKey } from '../lib/schedule';

interface DoseLockModalProps {
  medication: Medication | null;
  suggestedDose: number;
  showGramsEquivalent: boolean;
  onClose: () => void;
  onLock: (medId: string, lockedDose: number, note?: string) => void;
  onUnlock: (medId: string, shiftFromToday: boolean) => void;
}

export const DoseLockModal: React.FC<DoseLockModalProps> = ({
  medication,
  suggestedDose,
  showGramsEquivalent,
  onClose,
  onLock,
  onUnlock,
}) => {
  const [doseInput, setDoseInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [shiftFutureSteps, setShiftFutureSteps] = useState(true);

  useEffect(() => {
    if (!medication) return;
    if (medication.doseLock?.isLocked) {
      setDoseInput(String(medication.doseLock.lockedDose));
      setNoteInput(medication.doseLock.note ?? '');
    } else {
      setDoseInput(String(suggestedDose));
      setNoteInput('');
    }
    setShiftFutureSteps(true);
  }, [medication, suggestedDose]);

  if (!medication) return null;

  const isCurrentlyLocked = Boolean(medication.doseLock?.isLocked);

  const handleConfirmLock = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(doseInput.replace(',', '.'));
    if (isNaN(parsed) || parsed <= 0) return;
    onLock(medication.id, parsed, noteInput.trim() || undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#182032]/68 sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-md pearl-sheet rounded-t-3xl sm:rounded-3xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#1D2436]">
              {isCurrentlyLocked ? 'Фиксация дозы активна' : 'Зафиксировать дозу'}
            </h2>
            <p className="mt-0.5 text-xs text-[#5B6780]">
              {medication.name} · {medication.category}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-full text-[#5B6780] hover:bg-black/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-3 text-sm text-[#49556E] leading-relaxed">
          {isCurrentlyLocked
            ? `Доза зафиксирована на уровне ${formatDose(
                medication.doseLock!.lockedDose,
                medication.unit,
                showGramsEquivalent
              )} с ${formatRussianDate(
                medication.doseLock!.lockedAt
              )}. Автоматические повышения по календарю остановлены.`
            : 'Фиксация остановит автоматическое увеличение дозы по календарю. Удобно, когда текущая дозировка подошла или врач попросил остаться на ней.'}
        </p>

        <form onSubmit={handleConfirmLock} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="lock-dose-val"
              className="block text-xs font-semibold text-[#47536B] mb-1.5"
            >
              Зафиксировать суточную дозу ({medication.unit})
            </label>
            <input
              id="lock-dose-val"
              type="text"
              inputMode="decimal"
              value={doseInput}
              onChange={(e) => setDoseInput(e.target.value)}
              className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-4 text-sm font-mono text-[#1D2436] focus:outline-none focus:border-[#6380B2]"
            />
          </div>

          <div>
            <label
              htmlFor="lock-dose-note"
              className="block text-xs font-semibold text-[#47536B] mb-1.5"
            >
              Комментарий (необязательно)
            </label>
            <input
              id="lock-dose-note"
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Например, комфортная доза по решению врача"
              className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-4 text-sm text-[#1D2436] placeholder:text-[#8E98AE] focus:outline-none focus:border-[#6380B2]"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#27324C] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 text-center leading-snug hover:bg-[#1C253A] transition cursor-pointer"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              {isCurrentlyLocked
                ? 'Обновить зафиксированную дозу'
                : `Зафиксировать с ${formatRussianDate(toDateKey(new Date()))}`}
            </span>
          </button>
        </form>

        {isCurrentlyLocked && medication.scheduleMode === 'titration' && (
          <div className="mt-5 pt-4 border-t border-black/8 space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-[#47536B] cursor-pointer leading-relaxed">
              <input
                type="checkbox"
                checked={shiftFutureSteps}
                onChange={(e) => setShiftFutureSteps(e.target.checked)}
                className="mt-0.5 rounded border-[#BAC4D8] shrink-0"
              />
              <span>
                Сдвинуть оставшиеся календарные этапы титрации от сегодняшнего дня, чтобы не перескочить через дозы
              </span>
            </label>
            <button
              type="button"
              onClick={() => {
                onUnlock(medication.id, shiftFutureSteps);
                onClose();
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#EEF1F8] text-[#27324C] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 text-center leading-snug hover:bg-[#E2E7F3] transition cursor-pointer"
            >
              <Unlock className="w-4 h-4 shrink-0" />
              <span>Снять фиксацию и вернуть график</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
