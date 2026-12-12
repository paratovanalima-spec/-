import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, Pin, PinOff, Plus, Trash2, X } from 'lucide-react';
import { BoardNote, NoteTint } from '../types';
import { formatRussianDate, toDateKey, toTimeHHMM } from '../lib/schedule';

interface NotesBoardViewProps {
  notes: BoardNote[];
  onSaveNote: (note: {
    id?: string;
    title: string;
    content: string;
    tint: NoteTint;
    pinned: boolean;
  }) => void;
  onDeleteNote: (id: string) => void;
  onTogglePin: (id: string) => void;
}

const TINT_OPTIONS: Array<{ value: NoteTint; label: string; cardClass: string }> = [
  {
    value: 'mist',
    label: 'Туман',
    cardClass: 'bg-white/16 border-white/24',
  },
  {
    value: 'peach',
    label: 'Персик',
    cardClass:
      'bg-gradient-to-br from-[#FFE0CE]/26 via-white/16 to-[#F4A586]/22 border-[#FFE3D2]/34',
  },
  {
    value: 'dawn',
    label: 'Рассвет',
    cardClass:
      'bg-gradient-to-br from-[#FFF0C8]/24 via-white/15 to-[#A8B7E0]/22 border-[#FFF1CC]/32',
  },
  {
    value: 'dusk',
    label: 'Сумерки',
    cardClass:
      'bg-gradient-to-br from-[#2B334D]/58 via-[#3B4769]/46 to-[#4D5F82]/44 border-white/22',
  },
];

const LEON_LINES = [
  'Заметка на доске. Держись, ты справляешься.',
  'Всё записано. Не забывай беречь себя.',
  'Принял. Идём шаг за шагом.',
  'Сохранил. Я присмотрю за твоими заметками.',
  'Хорошо, что выписал это. Дыши спокойно.',
];

export const NotesBoardView: React.FC<NotesBoardViewProps> = React.memo(({
  notes,
  onSaveNote,
  onDeleteNote,
  onTogglePin,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tint, setTint] = useState<NoteTint>('peach');
  const [pinned, setPinned] = useState(false);

  // Leon appearance state triggered when saving a note
  const [leonVisible, setLeonVisible] = useState(false);
  const [leonAppearCount, setLeonAppearCount] = useState(0);
  const [leonLine, setLeonLine] = useState(LEON_LINES[0]);
  const [leonPinnedOpen, setLeonPinnedOpen] = useState(false);
  const leonTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (leonTimerRef.current) window.clearTimeout(leonTimerRef.current);
    };
  }, []);

  const triggerLeonAppearance = () => {
    if (leonTimerRef.current) {
      window.clearTimeout(leonTimerRef.current);
    }
    setLeonAppearCount((prev) => {
      const next = prev + 1;
      setLeonLine(LEON_LINES[next % LEON_LINES.length]);
      return next;
    });
    setLeonVisible(true);
    setLeonPinnedOpen(false);
    leonTimerRef.current = window.setTimeout(() => {
      setLeonVisible(false);
    }, 6500);
  };

  const handleKeepLeonOpen = () => {
    if (leonTimerRef.current) {
      window.clearTimeout(leonTimerRef.current);
      leonTimerRef.current = null;
    }
    setLeonPinnedOpen(true);
  };

  const handleCloseLeon = () => {
    if (leonTimerRef.current) {
      window.clearTimeout(leonTimerRef.current);
      leonTimerRef.current = null;
    }
    setLeonVisible(false);
    setLeonPinnedOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanContent = content.trim();
    const cleanTitle = title.trim();
    if (!cleanContent && !cleanTitle) return;

    onSaveNote({
      id: editingId ?? undefined,
      title: cleanTitle,
      content: cleanContent,
      tint,
      pinned,
    });

    setEditingId(null);
    setTitle('');
    setContent('');
    setPinned(false);
    triggerLeonAppearance();
  };

  const handleStartEdit = (note: BoardNote) => {
    setEditingId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setTint(note.tint);
    setPinned(note.pinned);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setPinned(false);
  };

  const sortedNotes = useMemo(() => {
    return [...notes].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [notes]);

  const formatNoteTimestamp = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return `${formatRussianDate(toDateKey(d))} · ${toTimeHHMM(d)}`;
  };

  const getTintClass = (t: NoteTint) =>
    TINT_OPTIONS.find((opt) => opt.value === t)?.cardClass ?? TINT_OPTIONS[0].cardClass;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Доска заметок
          </h1>
          <p className="mt-1 text-sm text-white/78">
            Мысли, самочувствие, вопросы врачу и всё важное — сохраняется прямо на доску.
          </p>
        </div>
        <span className="text-xs text-white/70 tabular-nums">
          Всего заметок · {notes.length}
        </span>
      </div>

      {/* Top Grid: Note Composer + Leon Appearance Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSubmit}
          className={`${
            leonVisible ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-3xl glass-panel p-5 sm:p-6 space-y-4`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">
              {editingId ? 'Редактировать заметку' : 'Новая заметка'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="min-h-[36px] px-3 rounded-xl bg-white/14 text-xs text-white/85 hover:bg-white/24 transition cursor-pointer"
              >
                Отмена
              </button>
            )}
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Заголовок (необязательно)"
            className="w-full min-h-[44px] rounded-2xl bg-white/14 border border-white/22 px-4 text-sm text-white placeholder:text-white/58 focus:outline-none focus:bg-white/20"
          />

          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Напиши, как прошёл день, что почувствовал после приёма или что хочешь не забыть..."
            className="w-full rounded-2xl bg-white/14 border border-white/22 px-4 py-3 text-sm text-white placeholder:text-white/58 focus:outline-none focus:bg-white/20 resize-y leading-relaxed"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            {/* Tint selector + pin toggle */}
            <div className="flex flex-wrap items-center gap-1.5">
              {TINT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTint(opt.value)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                    tint === opt.value
                      ? 'bg-white text-[#1E2538] font-semibold'
                      : 'bg-white/12 text-white/84 hover:bg-white/20'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setPinned((p) => !p)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer ${
                  pinned
                    ? 'bg-[#FFE5C2]/28 border border-[#FFE5C2]/45 text-[#FFF5E4]'
                    : 'bg-white/12 text-white/80 hover:bg-white/20'
                }`}
              >
                <Pin className="w-3.5 h-3.5 shrink-0" />
                <span>Закрепить</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={!title.trim() && !content.trim()}
              className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-2xl bg-white text-[#1E2538] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 text-center leading-tight hover:bg-white/92 active:scale-[0.985] transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{editingId ? 'Сохранить изменения' : 'Сохранить заметку'}</span>
            </button>
          </div>
        </form>

        {/* Leon Companion Pop-In Card on Save (GPU-only CSS keyframe animation) */}
        {leonVisible && (
          <aside
            key={leonAppearCount}
            onClick={handleKeepLeonOpen}
            className="animate-leon-in lg:col-span-5 relative overflow-hidden rounded-[2rem] border border-white/28 shadow-2xl bg-[#120F17]"
          >
            <div className="relative aspect-[4/5] sm:aspect-[16/11] lg:aspect-[4/4.3] w-full overflow-hidden">
              <img
                src="/assets/aistudio/image_bd8e82eb.png"
                alt="Леон подтверждает сохранение заметки"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
              />
              {/* Measured bottom contrast scrim */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(16, 14, 24, 0.14) 0%, rgba(16, 14, 24, 0.12) 48%, rgba(14, 16, 26, 0.86) 82%, rgba(14, 16, 26, 0.96) 100%)',
                }}
              />

              {/* Close button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseLeon();
                }}
                aria-label="Скрыть карточку"
                className="absolute top-3 right-3 min-h-[40px] min-w-[40px] rounded-full bg-black/50 border border-white/22 text-white/90 hover:bg-black/70 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Supportive caption over scrim */}
              <div className="absolute inset-x-0 bottom-0 p-5 space-y-1.5">
                <p className="text-xs text-[#FFDAB3]">
                  Леон · заметка сохранена
                </p>
                <p className="text-sm sm:text-base text-white leading-snug">
                  {leonLine}
                </p>
                {!leonPinnedOpen && (
                  <p className="text-[11px] text-white/60 pt-0.5">
                    Нажми на фото, чтобы оставить открытым
                  </p>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Saved Notes Masonry/Grid Board */}
      {sortedNotes.length === 0 ? (
        <div className="rounded-3xl glass-panel p-10 text-center space-y-2">
          <p className="text-base text-white">На доске пока пусто</p>
          <p className="text-xs text-white/74">
            Напиши первую заметку выше и нажми «Сохранить заметку».
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedNotes.map((note) => (
            <article
              key={note.id}
              className={`rounded-3xl border p-5 flex flex-col justify-between gap-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] ${getTintClass(
                note.tint
              )}`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] text-white/72 tabular-nums">
                    {formatNoteTimestamp(note.updatedAt)}
                    {note.pinned ? ' · Закреплено' : ''}
                  </span>
                </div>

                {note.title && (
                  <h3 className="text-base font-semibold text-white leading-snug">
                    {note.title}
                  </h3>
                )}

                {note.content && (
                  <p className="text-sm text-white/90 whitespace-pre-wrap leading-relaxed break-words">
                    {note.content}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-white/14 flex items-center justify-end gap-1">
                <button
                  type="button"
                  onClick={() => onTogglePin(note.id)}
                  aria-label={note.pinned ? 'Открепить заметку' : 'Закрепить заметку'}
                  title={note.pinned ? 'Открепить' : 'Закрепить'}
                  className="min-h-[40px] min-w-[40px] rounded-xl text-white/76 hover:text-white hover:bg-white/14 flex items-center justify-center transition cursor-pointer"
                >
                  {note.pinned ? (
                    <PinOff className="w-4 h-4 text-[#FFE4B5]" />
                  ) : (
                    <Pin className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleStartEdit(note)}
                  aria-label="Редактировать заметку"
                  title="Изменить"
                  className="min-h-[40px] min-w-[40px] rounded-xl text-white/76 hover:text-white hover:bg-white/14 flex items-center justify-center transition cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteNote(note.id)}
                  aria-label="Удалить заметку"
                  title="Удалить"
                  className="min-h-[40px] min-w-[40px] rounded-xl text-white/72 hover:text-[#FFD2C4] hover:bg-white/14 flex items-center justify-center transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
});
