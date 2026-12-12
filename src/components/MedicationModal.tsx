import React, { useEffect, useState } from 'react';
import { Calendar, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { DoseUnit, Medication, MedicationCategory, TitrationStep } from '../types';
import {
  formatDose,
  formatRussianDate,
  formatTabletCount,
  generateTitrationSteps,
  toDateKey,
} from '../lib/schedule';

interface MedicationModalProps {
  isOpen: boolean;
  initialMedication: Medication | null;
  showGramsEquivalent: boolean;
  onClose: () => void;
  onSave: (med: Medication) => void;
  onDelete?: (medId: string) => void;
}

const CATEGORIES: MedicationCategory[] = [
  'Антидепрессант',
  'Нормотимик',
  'Анксиолитик',
  'Поддержка',
  'Другое',
];

const UNITS: DoseUnit[] = ['мг', 'г', 'мкг', 'таб.', 'капли'];

export const MedicationModal: React.FC<MedicationModalProps> = ({
  isOpen,
  initialMedication,
  showGramsEquivalent,
  onClose,
  onSave,
  onDelete,
}) => {
  const today = toDateKey(new Date());

  const [name, setName] = useState('');
  const [category, setCategory] = useState<MedicationCategory>('Антидепрессант');
  const [unit, setUnit] = useState<DoseUnit>('мг');
  const [tabletStrength, setTabletStrength] = useState<string>('50');
  const [times, setTimes] = useState<string[]>(['09:00']);
  const [scheduleMode, setScheduleMode] = useState<'titration' | 'fixed'>('titration');
  const [fixedDailyDose, setFixedDailyDose] = useState<string>('50');
  const [instructions, setInstructions] = useState('');
  const [stockCount, setStockCount] = useState<string>('30');

  // Auto-titration generator inputs
  const [autoStartDate, setAutoStartDate] = useState(today);
  const [autoStartDose, setAutoStartDose] = useState('25');
  const [autoTargetDose, setAutoTargetDose] = useState('100');
  const [autoStepIncrement, setAutoStepIncrement] = useState('25');
  const [autoIntervalDays, setAutoIntervalDays] = useState('7');
  const [steps, setSteps] = useState<TitrationStep[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (initialMedication) {
      setName(initialMedication.name);
      setCategory(initialMedication.category);
      setUnit(initialMedication.unit);
      setTabletStrength(
        initialMedication.tabletStrength !== undefined
          ? String(initialMedication.tabletStrength)
          : ''
      );
      setTimes(initialMedication.times.length > 0 ? [...initialMedication.times] : ['09:00']);
      setScheduleMode(initialMedication.scheduleMode);
      setFixedDailyDose(String(initialMedication.fixedDailyDose));
      setInstructions(initialMedication.instructions ?? '');
      setStockCount(
        initialMedication.stockCount !== undefined ? String(initialMedication.stockCount) : ''
      );

      if (initialMedication.titrationSteps.length > 0) {
        const sorted = [...initialMedication.titrationSteps].sort((a, b) =>
          a.startDate.localeCompare(b.startDate)
        );
        setSteps(sorted);
        setAutoStartDate(sorted[0].startDate);
        setAutoStartDose(String(sorted[0].dailyDose));
        setAutoTargetDose(String(sorted[sorted.length - 1].dailyDose));
      } else {
        setSteps(
          generateTitrationSteps({
            startDate: today,
            startDose: initialMedication.fixedDailyDose || 25,
            targetDose: (initialMedication.fixedDailyDose || 25) * 2,
            stepIncrement: 25,
            intervalDays: 7,
          })
        );
      }
    } else {
      setName('');
      setCategory('Антидепрессант');
      setUnit('мг');
      setTabletStrength('50');
      setTimes(['09:00']);
      setScheduleMode('titration');
      setFixedDailyDose('50');
      setInstructions('');
      setStockCount('28');
      setAutoStartDate(today);
      setAutoStartDose('25');
      setAutoTargetDose('100');
      setAutoStepIncrement('25');
      setAutoIntervalDays('7');
      setSteps(
        generateTitrationSteps({
          startDate: today,
          startDose: 25,
          targetDose: 100,
          stepIncrement: 25,
          intervalDays: 7,
        })
      );
    }
  }, [isOpen, initialMedication, today]);

  if (!isOpen) return null;

  const handleGenerateSteps = () => {
    const startDose = parseFloat(autoStartDose.replace(',', '.'));
    const targetDose = parseFloat(autoTargetDose.replace(',', '.'));
    const increment = parseFloat(autoStepIncrement.replace(',', '.'));
    const interval = parseInt(autoIntervalDays, 10);

    if (
      !autoStartDate ||
      isNaN(startDose) ||
      isNaN(targetDose) ||
      isNaN(increment) ||
      isNaN(interval) ||
      startDose <= 0 ||
      targetDose <= 0 ||
      increment <= 0 ||
      interval <= 0
    ) {
      setErrorMsg('Проверьте числовые значения для расчёта графика титрации.');
      return;
    }

    setErrorMsg(null);
    const generated = generateTitrationSteps({
      startDate: autoStartDate,
      startDose,
      targetDose,
      stepIncrement: increment,
      intervalDays: interval,
    });
    setSteps(generated);
  };

  const handleAddManualStep = () => {
    const last = steps[steps.length - 1];
    const nextStart = last?.endDate
      ? last.endDate
      : last
      ? last.startDate
      : today;
    const nextDose = last ? last.dailyDose + 25 : 25;
    setSteps([
      ...steps,
      {
        id: `step-${Date.now()}`,
        startDate: nextStart,
        dailyDose: nextDose,
        label: `Этап ${steps.length + 1}`,
      },
    ]);
  };

  const handleUpdateStep = (idx: number, patch: Partial<TitrationStep>) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleRemoveStep = (idx: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddTime = () => {
    const suggested = times.includes('21:00') ? '14:00' : '21:00';
    setTimes([...times, suggested]);
  };

  const handleUpdateTime = (idx: number, val: string) => {
    setTimes((prev) => prev.map((t, i) => (i === idx ? val : t)));
  };

  const handleRemoveTime = (idx: number) => {
    if (times.length <= 1) return;
    setTimes((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Введите название препарата.');
      return;
    }

    const cleanTimes = Array.from(new Set(times.filter(Boolean))).sort();
    if (cleanTimes.length === 0) {
      setErrorMsg('Добавьте хотя бы одно время приёма.');
      return;
    }

    const parsedFixed = parseFloat(fixedDailyDose.replace(',', '.'));
    if (scheduleMode === 'fixed' && (isNaN(parsedFixed) || parsedFixed <= 0)) {
      setErrorMsg('Укажите корректную дозу больше нуля.');
      return;
    }

    const sortedSteps = [...steps]
      .filter((s) => s.startDate && s.dailyDose > 0)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    if (scheduleMode === 'titration' && sortedSteps.length === 0) {
      setErrorMsg('Добавьте хотя бы один этап дозировки или нажмите «Рассчитать этапы».');
      return;
    }

    const parsedTablet = parseFloat(tabletStrength.replace(',', '.'));
    const parsedStock = parseInt(stockCount, 10);

    const med: Medication = {
      id: initialMedication?.id ?? `med-${Date.now()}`,
      name: trimmedName,
      category,
      unit,
      tabletStrength: !isNaN(parsedTablet) && parsedTablet > 0 ? parsedTablet : undefined,
      times: cleanTimes,
      scheduleMode,
      fixedDailyDose:
        scheduleMode === 'fixed'
          ? parsedFixed
          : sortedSteps[0]?.dailyDose ?? (parsedFixed || 25),
      titrationSteps: scheduleMode === 'titration' ? sortedSteps : [],
      doseLock: initialMedication?.doseLock,
      instructions: instructions.trim() || undefined,
      stockCount: !isNaN(parsedStock) && parsedStock >= 0 ? parsedStock : undefined,
      isActive: initialMedication?.isActive ?? true,
      createdAt: initialMedication?.createdAt ?? today,
    };

    onSave(med);
    onClose();
  };

  const parsedTabletStrength = parseFloat(tabletStrength.replace(',', '.'));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#182032]/68 sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-xl max-h-[92dvh] pearl-sheet rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle on mobile */}
        <div className="sm:hidden flex justify-center pt-3 pb-1">
          <div className="w-10 h-1.5 rounded-full bg-[#CBD2E1]" />
        </div>

        {/* Header */}
        <div className="px-6 pt-3 sm:pt-5 pb-4 border-b border-black/8 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#1D2436]">
              {initialMedication ? 'Настройка препарата' : 'Новый препарат'}
            </h2>
            <p className="text-xs text-[#5B6780] mt-0.5">
              Время приёма, единицы (мг/г) и график увеличения доз
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-[#5B6780] hover:bg-black/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable form body */}
        <form id="med-editor-form" onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {errorMsg && (
            <div className="rounded-2xl bg-[#FCECE8] border border-[#E9A99B] px-4 py-3 text-sm text-[#8F2E1E]">
              {errorMsg}
            </div>
          )}

          {/* Basic info */}
          <div className="space-y-3.5">
            <div>
              <label htmlFor="med-name" className="block text-xs font-semibold text-[#47536B] mb-1.5">
                Название препарата
              </label>
              <input
                id="med-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например, Сертралин, Эсциталопрам, Венлафаксин"
                className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-4 py-2.5 text-sm text-[#1D2436] placeholder:text-[#8E98AE] focus:outline-none focus:border-[#6380B2]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="med-cat" className="block text-xs font-semibold text-[#47536B] mb-1.5">
                  Категория
                </label>
                <select
                  id="med-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MedicationCategory)}
                  className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-3.5 py-2.5 text-sm text-[#1D2436] focus:outline-none focus:border-[#6380B2]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="med-unit" className="block text-xs font-semibold text-[#47536B] mb-1.5">
                  Единица дозы
                </label>
                <select
                  id="med-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as DoseUnit)}
                  className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-3.5 py-2.5 text-sm text-[#1D2436] focus:outline-none focus:border-[#6380B2]"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="med-tablet" className="block text-xs font-semibold text-[#47536B] mb-1.5">
                  В 1 таблетке ({unit})
                </label>
                <input
                  id="med-tablet"
                  type="text"
                  inputMode="decimal"
                  value={tabletStrength}
                  onChange={(e) => setTabletStrength(e.target.value)}
                  placeholder="Напр. 50"
                  className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-4 py-2.5 text-sm text-[#1D2436] tabular-nums placeholder:text-[#8E98AE] focus:outline-none focus:border-[#6380B2]"
                />
              </div>

              <div>
                <label htmlFor="med-stock" className="block text-xs font-semibold text-[#47536B] mb-1.5">
                  Остаток (таблеток)
                </label>
                <input
                  id="med-stock"
                  type="number"
                  min={0}
                  value={stockCount}
                  onChange={(e) => setStockCount(e.target.value)}
                  placeholder="Напр. 28"
                  className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-4 py-2.5 text-sm text-[#1D2436] tabular-nums placeholder:text-[#8E98AE] focus:outline-none focus:border-[#6380B2]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="med-instr" className="block text-xs font-semibold text-[#47536B] mb-1.5">
                Заметка к приёму (необязательно)
              </label>
              <input
                id="med-instr"
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Например, после завтрака или за час до сна"
                className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-4 py-2.5 text-sm text-[#1D2436] placeholder:text-[#8E98AE] focus:outline-none focus:border-[#6380B2]"
              />
            </div>
          </div>

          {/* Intake times */}
          <div className="border-t border-black/8 pt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#47536B]">Время приёма</span>
              <button
                type="button"
                onClick={handleAddTime}
                className="text-xs font-semibold text-[#46639A] hover:text-[#2F4775] flex items-center gap-1 min-h-[36px] px-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить время</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {times.map((t, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1.5 rounded-2xl bg-white border border-[#D9DFEC] pl-3 pr-1.5 py-1"
                >
                  <input
                    type="time"
                    value={t}
                    onChange={(e) => handleUpdateTime(idx, e.target.value)}
                    className="text-sm font-mono font-medium text-[#1D2436] focus:outline-none"
                  />
                  {times.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTime(idx)}
                      aria-label="Удалить время"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-xl text-[#7B869C] hover:text-[#B93D28] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {times.length > 1 && (
              <p className="mt-2 text-xs text-[#64708A]">
                Суточная доза автоматически делится поровну на {times.length} приёма.
              </p>
            )}
          </div>

          {/* Dosage mode switcher */}
          <div className="border-t border-black/8 pt-4">
            <span className="block text-xs font-semibold text-[#47536B] mb-2">
              Схема дозировки
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#E7EBF4]">
              <button
                type="button"
                onClick={() => setScheduleMode('titration')}
                className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold text-center leading-tight transition cursor-pointer ${
                  scheduleMode === 'titration'
                    ? 'bg-white text-[#1D2436] shadow-sm'
                    : 'text-[#55617A] hover:text-[#1D2436]'
                }`}
              >
                По календарю
              </button>
              <button
                type="button"
                onClick={() => setScheduleMode('fixed')}
                className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold text-center leading-tight transition cursor-pointer ${
                  scheduleMode === 'fixed'
                    ? 'bg-white text-[#1D2436] shadow-sm'
                    : 'text-[#55617A] hover:text-[#1D2436]'
                }`}
              >
                Постоянная доза
              </button>
            </div>

            {scheduleMode === 'fixed' ? (
              <div className="mt-4">
                <label htmlFor="fixed-dose" className="block text-xs font-semibold text-[#47536B] mb-1.5">
                  Суточная доза ({unit})
                </label>
                <input
                  id="fixed-dose"
                  type="text"
                  inputMode="decimal"
                  value={fixedDailyDose}
                  onChange={(e) => setFixedDailyDose(e.target.value)}
                  className="w-full min-h-[44px] rounded-2xl bg-white border border-[#D9DFEC] px-4 py-2.5 text-sm font-mono text-[#1D2436] focus:outline-none focus:border-[#6380B2]"
                />
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {/* Auto-titration generator */}
                <div className="rounded-2xl bg-[#EEF1F8] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#2A3650] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#506C9E]" />
                      Автоматический расчёт до целевой дозы
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[#5B6780] mb-1">Дата старта</label>
                      <input
                        type="date"
                        value={autoStartDate}
                        onChange={(e) => setAutoStartDate(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-white border border-[#D9DFEC] px-2.5 py-1.5 text-xs text-[#1D2436] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5B6780] mb-1">
                        Стартовая ({unit})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={autoStartDose}
                        onChange={(e) => setAutoStartDose(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-white border border-[#D9DFEC] px-2.5 py-1.5 text-xs font-mono text-[#1D2436]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5B6780] mb-1">
                        Целевая ({unit})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={autoTargetDose}
                        onChange={(e) => setAutoTargetDose(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-white border border-[#D9DFEC] px-2.5 py-1.5 text-xs font-mono text-[#1D2436]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5B6780] mb-1">
                        Шаг ({unit})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={autoStepIncrement}
                        onChange={(e) => setAutoStepIncrement(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-white border border-[#D9DFEC] px-2.5 py-1.5 text-xs font-mono text-[#1D2436]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5B6780] mb-1">
                        Каждые (дней)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={autoIntervalDays}
                        onChange={(e) => setAutoIntervalDays(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-white border border-[#D9DFEC] px-2.5 py-1.5 text-xs font-mono text-[#1D2436]"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={handleGenerateSteps}
                        className="w-full min-h-[40px] rounded-xl bg-[#2B3754] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#1E273D] transition cursor-pointer whitespace-nowrap px-2"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Рассчитать</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Editable calendar phases */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#47536B]">
                      Календарные этапы ({steps.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddManualStep}
                      className="text-xs font-semibold text-[#46639A] hover:text-[#2F4775] flex items-center gap-1 min-h-[36px] px-2 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Добавить этап</span>
                    </button>
                  </div>

                  {steps.map((step, idx) => {
                    const tabStr = formatTabletCount(
                      step.dailyDose,
                      !isNaN(parsedTabletStrength) ? parsedTabletStrength : undefined
                    );
                    return (
                      <div
                        key={step.id}
                        className="rounded-2xl bg-white border border-[#DCE2EE] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#2A3650]">
                            Этап {idx + 1} · {formatDose(step.dailyDose, unit, showGramsEquivalent)}
                            {tabStr ? ` · ${tabStr}` : ''}
                          </span>
                          {steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveStep(idx)}
                              aria-label="Удалить этап"
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#7E89A0] hover:text-[#B93D28] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] text-[#6A768E] mb-0.5">С даты</label>
                            <input
                              type="date"
                              value={step.startDate}
                              onChange={(e) =>
                                handleUpdateStep(idx, { startDate: e.target.value })
                              }
                              className="w-full min-h-[40px] rounded-xl bg-[#F7F8FC] border border-[#DCE2EE] px-2.5 text-xs text-[#1D2436] tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#6A768E] mb-0.5">
                              По дату (или пусто)
                            </label>
                            <input
                              type="date"
                              value={step.endDate ?? ''}
                              onChange={(e) =>
                                handleUpdateStep(idx, {
                                  endDate: e.target.value || undefined,
                                })
                              }
                              className="w-full min-h-[40px] rounded-xl bg-[#F7F8FC] border border-[#DCE2EE] px-2.5 text-xs text-[#1D2436] tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#6A768E] mb-0.5">
                              Доза ({unit})
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={step.dailyDose}
                              onChange={(e) => {
                                const v = parseFloat(e.target.value.replace(',', '.'));
                                if (!isNaN(v)) handleUpdateStep(idx, { dailyDose: v });
                              }}
                              className="w-full min-h-[40px] rounded-xl bg-[#F7F8FC] border border-[#DCE2EE] px-2.5 text-xs font-mono text-[#1D2436]"
                            />
                          </div>
                        </div>
                        <p className="text-[11px] text-[#6A768E]">
                          {step.endDate
                            ? `${formatRussianDate(step.startDate)} — ${formatRussianDate(step.endDate)}`
                            : `С ${formatRussianDate(step.startDate)} и далее`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Pinned footer actions */}
        <div className="px-5 sm:px-6 py-4 border-t border-black/8 bg-[#F4F5F9]/90 flex flex-wrap items-center justify-between gap-2.5 pb-safe">
          {initialMedication && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(initialMedication.id);
                onClose();
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold text-[#B43D29] hover:bg-[#FCECE8] transition cursor-pointer"
            >
              Удалить
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold text-[#55617A] hover:bg-black/5 transition cursor-pointer"
            >
              Отмена
            </button>
          )}
          <button
            type="submit"
            form="med-editor-form"
            className="flex-1 sm:flex-none min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#27324C] text-white text-xs sm:text-sm font-semibold text-center leading-tight hover:bg-[#1C253A] active:scale-[0.99] transition cursor-pointer"
          >
            Сохранить препарат
          </button>
        </div>
      </div>
    </div>
  );
};
