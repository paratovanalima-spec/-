import React, { useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarPlus,
  CloudUpload,
  Copy,
  Database,
  Download,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Type,
  Upload,
  Volume2,
} from 'lucide-react';
import { BoardNote, DailyCheckIn, IntakeLog, Medication, ReminderSettings } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { GitHubRepoInfo, GitHubSyncPrefs, GitHubUserInfo } from '../lib/githubSync';
import {
  clearStoredBukaMono,
  exportBackupJSON,
  exportJournalCSV,
  exportPhoneCalendarRemindersICS,
  FIGHT_CLUB_REPEAT_REMINDER,
  getNextFightClubReminder,
  getNotificationPermissionState,
  PersistedState,
  playGentleChime,
  requestNotificationPermissionSafely,
  SafeNotificationPermission,
  saveAndApplyBukaMono,
  sendBrowserNotification,
} from '../lib/storage';

interface SettingsViewProps {
  reminders: ReminderSettings;
  medications: Medication[];
  logs: Record<string, IntakeLog>;
  checkIns: Record<string, DailyCheckIn>;
  notes: BoardNote[];
  customFontName: string | null;
  onFontNameChange: (name: string | null) => void;
  onUpdateReminders: (patch: Partial<ReminderSettings>) => void;
  onImportBackup: (state: PersistedState) => void;
  onResetAllData: () => void;
  onNotifyToast: (msg: string) => void;
  githubConfigured: boolean;
  githubCallbackUrl: string;
  githubUser: GitHubUserInfo | null;
  githubRepos: GitHubRepoInfo[];
  githubPrefs: GitHubSyncPrefs | null;
  githubSyncing: boolean;
  githubError: string | null;
  hasRemoteBackupToRestore: boolean;
  onConnectGitHub: () => void;
  onDisconnectGitHub: () => void;
  onSelectGitHubRepo: (fullName: string) => void;
  onCreatePrivateGitHubRepo: () => void;
  onToggleGitHubAutoSync: (enabled: boolean) => void;
  onSyncNowGitHub: () => void;
  onRestoreFromGitHub: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  reminders,
  medications,
  logs,
  checkIns,
  notes,
  customFontName,
  onFontNameChange,
  onUpdateReminders,
  onImportBackup,
  onResetAllData,
  onNotifyToast,
  githubConfigured,
  githubCallbackUrl,
  githubUser,
  githubRepos,
  githubPrefs,
  githubSyncing,
  githubError,
  hasRemoteBackupToRestore,
  onConnectGitHub,
  onDisconnectGitHub,
  onSelectGitHubRepo,
  onCreatePrivateGitHubRepo,
  onToggleGitHubAutoSync,
  onSyncNowGitHub,
  onRestoreFromGitHub,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [permission, setPermission] = useState<SafeNotificationPermission>(() =>
    getNotificationPermissionState()
  );

  const handleRequestNotifications = async () => {
    const res = await requestNotificationPermissionSafely();
    setPermission(res);

    if (res === 'granted') {
      onUpdateReminders({ enabled: true });
      const firstPhrase = getNextFightClubReminder();
      const delivery = await sendBrowserNotification(
        'Бойцовский клуб · Уведомления включены',
        firstPhrase,
        `fc-enable-${Date.now()}`
      );
      if (reminders.soundEnabled) playGentleChime();
      onNotifyToast(
        delivery.delivered
          ? 'Уведомления включены и проверены на устройстве.'
          : 'Разрешение получено. Напоминания активны.'
      );
    } else if (res === 'ios-needs-home-screen') {
      onNotifyToast(
        'На iPhone сначала добавь «Бойцовский клуб» на экран «Домой» через Safari → Поделиться.'
      );
    } else if (res === 'denied') {
      onNotifyToast(
        'Уведомления заблокированы в настройках браузера — разреши их для сайта или добавь в календарь телефона (.ics).'
      );
    } else {
      onNotifyToast(
        'Системные пуши недоступны в этом окне — открой ссылку прямо на телефоне или добавь в календарь (.ics).'
      );
    }
  };

  const handleTestNotification = async () => {
    if (reminders.soundEnabled) {
      playGentleChime();
    }
    const phrase = getNextFightClubReminder();
    const delivery = await sendBrowserNotification(
      'Бойцовский клуб',
      phrase,
      `fc-test-${Date.now()}`
    );
    if (delivery.delivered) {
      onNotifyToast(phrase);
    } else if (permission !== 'granted') {
      onNotifyToast(`Предпросмотр: ${phrase} (нажми «Разрешить уведомления» для пушей на телефон)`);
    } else {
      onNotifyToast(phrase);
    }
  };

  const handleTestRepeatNotification = async () => {
    if (reminders.soundEnabled) {
      playGentleChime();
    }
    await sendBrowserNotification(
      'Бойцовский клуб · Повторное',
      FIGHT_CLUB_REPEAT_REMINDER,
      `fc-repeat-test-${Date.now()}`
    );
    onNotifyToast(FIGHT_CLUB_REPEAT_REMINDER);
  };

  const handleExportPhoneCalendar = () => {
    const count = exportPhoneCalendarRemindersICS(
      medications,
      reminders.showGramsEquivalent
    );
    if (count === 0) {
      onNotifyToast('Нет активных препаратов со временем приёма.');
    } else {
      onNotifyToast(
        `Скачан файл напоминаний (${count}) — открой его на телефоне, чтобы добавить в системный Календарь.`
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as PersistedState;
        if (!Array.isArray(parsed.medications)) {
          onNotifyToast('Файл не похож на резервную копию «Бойцовский клуб».');
          return;
        }
        onImportBackup({
          ...parsed,
          notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        });
        onNotifyToast('Резервная копия успешно восстановлена.');
      } catch {
        onNotifyToast('Не удалось прочитать файл резервной копии.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleFontUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loadedName = await saveAndApplyBukaMono(file);
      onFontNameChange(loadedName);
      onNotifyToast(`Шрифт «${loadedName}» применён ко всему приложению.`);
    } catch {
      onNotifyToast('Не удалось загрузить файл шрифта (.ttf, .otf или .woff2).');
    }
    e.target.value = '';
  };

  const permissionText =
    permission === 'granted'
      ? 'Разрешены на устройстве'
      : permission === 'denied'
      ? 'Заблокированы в настройках браузера'
      : permission === 'ios-needs-home-screen'
      ? 'Для iPhone сначала добавь на экран «Домой»'
      : permission === 'unsupported'
      ? 'Используй календарь телефона (.ics) или открой в браузере'
      : 'Ожидают разрешения';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Уведомления и настройки
        </h1>
        <p className="mt-1 text-sm text-white/78">
          Настройте напоминания, отображение граммов и установку приложения на телефон.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Notifications card */}
        <section className="lg:col-span-7 rounded-3xl glass-panel p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-white">Напоминания о приёме</h2>
              <p className="mt-0.5 text-xs text-white/74">
                Статус системных уведомлений · {permissionText}
              </p>
            </div>
            <Bell className="w-5 h-5 text-white/80 shrink-0 mt-0.5" />
          </div>

          <div className="flex flex-wrap gap-2.5">
            {permission !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestNotifications}
                className="w-full sm:w-auto min-h-[46px] px-4 py-2.5 rounded-2xl bg-white text-[#1E2538] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 text-center leading-snug hover:bg-white/92 transition cursor-pointer"
              >
                <BellRing className="w-4 h-4 shrink-0" />
                <span>Разрешить уведомления</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleTestNotification}
              className="w-full sm:w-auto min-h-[46px] px-4 py-2.5 rounded-2xl glass-tile text-xs sm:text-sm font-medium text-white flex items-center justify-center gap-2 text-center leading-snug cursor-pointer"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>Проверить уведомление</span>
            </button>
            <button
              type="button"
              onClick={handleTestRepeatNotification}
              className="w-full sm:w-auto min-h-[46px] px-4 py-2.5 rounded-2xl glass-tile text-xs sm:text-sm font-medium text-white flex items-center justify-center gap-2 text-center leading-snug cursor-pointer"
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span>Тест повторного</span>
            </button>
          </div>

          {/* Native phone calendar reminders (.ics) for 100% delivery even when app is closed */}
          <div className="rounded-2xl bg-white/10 border border-white/18 p-4 space-y-2.5">
            <p className="text-xs text-white/86 leading-relaxed">
              Чтобы напоминания точно приходили на телефон даже с выключенным экраном и закрытым браузером, добавь расписание в системный календарь телефона (включая повтор через 5 минут при игноре).
            </p>
            <button
              type="button"
              onClick={handleExportPhoneCalendar}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-white/22 hover:bg-white/30 border border-white/28 text-xs font-semibold text-white flex items-center justify-center gap-2 text-center leading-snug transition cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4 shrink-0" />
              <span>Добавить в календарь телефона (.ics)</span>
            </button>
          </div>

          <div className="divide-y divide-white/14 pt-1">
            {/* Toggle: Reminders active */}
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white leading-snug">Показывать напоминания по времени</p>
                <p className="text-xs text-white/70 mt-0.5 leading-snug">
                  Мягкое уведомление, когда наступает время приёма таблетки
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={reminders.enabled}
                onClick={() => onUpdateReminders({ enabled: !reminders.enabled })}
                className={`relative w-12 h-7 rounded-full transition shrink-0 cursor-pointer ${
                  reminders.enabled ? 'bg-white' : 'bg-white/22'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full transition-transform ${
                    reminders.enabled
                      ? 'translate-x-6 bg-[#27324C]'
                      : 'translate-x-1 bg-white'
                  }`}
                />
              </button>
            </div>

            {/* Toggle: Gentle chime */}
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white leading-snug">Мягкий звуковой сигнал</p>
                <p className="text-xs text-white/70 mt-0.5 leading-snug">
                  Спокойный гармоничный аккорд вместо резкого будильника
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={reminders.soundEnabled}
                onClick={() => onUpdateReminders({ soundEnabled: !reminders.soundEnabled })}
                className={`relative w-12 h-7 rounded-full transition shrink-0 cursor-pointer ${
                  reminders.soundEnabled ? 'bg-white' : 'bg-white/22'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full transition-transform ${
                    reminders.soundEnabled
                      ? 'translate-x-6 bg-[#27324C]'
                      : 'translate-x-1 bg-white'
                  }`}
                />
              </button>
            </div>

            {/* Toggle: Show grams equivalent */}
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white leading-snug">Показывать эквивалент в граммах</p>
                <p className="text-xs text-white/70 mt-0.5 leading-snug">
                  Например, 50 мг · 0,05 г рядом с каждым приёмом
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={reminders.showGramsEquivalent}
                onClick={() =>
                  onUpdateReminders({
                    showGramsEquivalent: !reminders.showGramsEquivalent,
                  })
                }
                className={`relative w-12 h-7 rounded-full transition shrink-0 cursor-pointer ${
                  reminders.showGramsEquivalent ? 'bg-white' : 'bg-white/22'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full transition-transform ${
                    reminders.showGramsEquivalent
                      ? 'translate-x-6 bg-[#27324C]'
                      : 'translate-x-1 bg-white'
                  }`}
                />
              </button>
            </div>

            {/* Snooze duration */}
            <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white leading-snug">Отложить напоминание на</p>
                <p className="text-xs text-white/70 mt-0.5 leading-snug">
                  Если сейчас нет воды под рукой
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[10, 15, 30].map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => onUpdateReminders({ snoozeMinutes: min })}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold tabular-nums transition cursor-pointer whitespace-nowrap ${
                      reminders.snoozeMinutes === min
                        ? 'bg-white text-[#1E2538]'
                        : 'bg-white/14 text-white hover:bg-white/22'
                    }`}
                  >
                    {min} мин
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Phone installation, GitHub DB & Data Backup */}
        <section className="lg:col-span-5 space-y-5">
          {/* GitHub Database Auto-Sync Card */}
          <div className="rounded-3xl glass-panel-warm p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-white">База данных в GitHub</h2>
                <p className="mt-1 text-xs text-white/80 leading-relaxed">
                  {githubUser
                    ? `Подключён аккаунт @${githubUser.login}. Все отметки, график доз и заметки автоматически сохраняются в приватный файл data/medications-db.json.`
                    : 'Автоматическое сохранение всех приёмов, доз и заметок в ваш приватный репозиторий GitHub, чтобы данные никогда не потерялись.'}
                </p>
              </div>
              <Database className="w-5 h-5 text-white/85 shrink-0 mt-0.5" />
            </div>

            {!githubUser ? (
              <div className="space-y-3">
                {githubConfigured ? (
                  <button
                    type="button"
                    onClick={onConnectGitHub}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-white text-[#1E2538] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 text-center leading-snug hover:bg-white/92 transition cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4 shrink-0" />
                    <span>Подключить GitHub</span>
                  </button>
                ) : (
                  <div className="rounded-2xl bg-white/12 border border-white/22 p-3.5 space-y-2.5 text-xs text-white/86 leading-relaxed">
                    <p className="font-semibold text-white">
                      Для входа через GitHub добавь ключи OAuth App в секреты проекта:
                    </p>
                    <p>
                      Укажи переменные <span className="font-mono text-[#FFE5BA]">GITHUB_CLIENT_ID</span> и{' '}
                      <span className="font-mono text-[#FFE5BA]">GITHUB_CLIENT_SECRET</span>.
                    </p>
                    {githubCallbackUrl && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-white/70">Callback URL для GitHub:</p>
                        <div className="flex items-center gap-1.5">
                          <code className="min-w-0 flex-1 rounded-xl bg-black/22 px-2.5 py-2 text-[11px] text-white/92 break-all">
                            {githubCallbackUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(githubCallbackUrl);
                              onNotifyToast('Callback URL скопирован');
                            }}
                            aria-label="Скопировать Callback URL"
                            className="min-h-[36px] min-w-[36px] rounded-xl bg-white/18 hover:bg-white/28 text-white flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {githubError && (
                  <p className="text-xs text-[#FFD3C5] leading-snug">{githubError}</p>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* Repo selection */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-white/78">
                    <span>Репозиторий для базы</span>
                    {githubPrefs && (
                      <span className="inline-flex items-center gap-1 text-[#FFE5BA]">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>{githubPrefs.isPrivate ? 'Приватный' : 'Публичный'}</span>
                      </span>
                    )}
                  </div>

                  {githubRepos.length > 0 ? (
                    <select
                      aria-label="Репозиторий GitHub для сохранения базы"
                      value={githubPrefs?.fullName ?? ''}
                      onChange={(e) => onSelectGitHubRepo(e.target.value)}
                      className="w-full min-h-[44px] rounded-2xl bg-white/16 border border-white/26 px-3.5 text-xs text-white focus:outline-none"
                    >
                      {!githubPrefs && (
                        <option value="" className="text-[#1D2436]">
                          Выберите репозиторий...
                        </option>
                      )}
                      {githubRepos.map((repo) => (
                        <option key={repo.fullName} value={repo.fullName} className="text-[#1D2436]">
                          {repo.fullName} {repo.isPrivate ? '(приватный)' : '(публичный)'}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      disabled={githubSyncing}
                      onClick={onCreatePrivateGitHubRepo}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white text-[#1E2538] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Database className="w-4 h-4 shrink-0" />
                      <span>Создать приватный fight-club-meds-db</span>
                    </button>
                  )}
                </div>

                {/* Notice when existing backup detected in chosen repo */}
                {hasRemoteBackupToRestore && githubPrefs && (
                  <div className="rounded-2xl bg-[#FFE5C2]/18 border border-[#FFE5C2]/36 p-3.5 space-y-2.5 text-xs text-[#FFF4E0]">
                    <p className="leading-snug">
                      В репозитории <strong>{githubPrefs.fullName}</strong> уже есть сохранённые записи. Восстановить их или заменить текущими?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={githubSyncing}
                        onClick={onRestoreFromGitHub}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white text-[#1E2538] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Загрузить из GitHub
                      </button>
                      <button
                        type="button"
                        disabled={githubSyncing}
                        onClick={onSyncNowGitHub}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/20 text-white font-medium cursor-pointer disabled:opacity-50"
                      >
                        Перезаписать текущими
                      </button>
                    </div>
                  </div>
                )}

                {/* Auto-sync toggle */}
                {githubPrefs && (
                  <div className="py-2 border-y border-white/14 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white leading-snug">
                        Авто-отправка при изменениях
                      </p>
                      <p className="text-[11px] text-white/72 mt-0.5 leading-snug tabular-nums">
                        {githubSyncing
                          ? 'Отправляем в GitHub...'
                          : githubPrefs.lastSyncedAt
                          ? `Сохранено · ${new Date(githubPrefs.lastSyncedAt).toLocaleTimeString('ru-RU', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : 'Сразу после каждой отметки в приложении'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={githubPrefs.autoSync}
                      onClick={() => onToggleGitHubAutoSync(!githubPrefs.autoSync)}
                      className={`relative w-12 h-7 rounded-full transition shrink-0 cursor-pointer ${
                        githubPrefs.autoSync ? 'bg-white' : 'bg-white/22'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full transition-transform ${
                          githubPrefs.autoSync
                            ? 'translate-x-6 bg-[#27324C]'
                            : 'translate-x-1 bg-white'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {githubError && (
                  <p className="text-xs text-[#FFD3C5] leading-snug">{githubError}</p>
                )}

                {/* Manual sync & restore actions */}
                {githubPrefs && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={githubSyncing}
                      onClick={onSyncNowGitHub}
                      className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white text-[#1E2538] text-xs font-semibold flex items-center justify-center gap-1.5 text-center leading-tight hover:bg-white/92 transition cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${githubSyncing ? 'animate-spin' : ''}`} />
                      <span>Отправить сейчас</span>
                    </button>

                    <button
                      type="button"
                      disabled={githubSyncing}
                      onClick={onRestoreFromGitHub}
                      className="min-h-[44px] px-3.5 py-2 rounded-2xl glass-tile text-xs font-semibold text-white flex items-center justify-center gap-1.5 text-center leading-tight cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Загрузить из GitHub</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onDisconnectGitHub}
                  className="min-h-[38px] text-xs text-white/74 hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Отключить GitHub</span>
                </button>
              </div>
            )}
          </div>

          <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">Приложение на телефон</h2>
                <p className="mt-1 text-xs text-white/80 leading-relaxed">
                  Установите «Бойцовский клуб» на главный экран iPhone или Android — оно работает офлайн и хранит все ваши записи на устройстве.
                </p>
              </div>
              <Smartphone className="w-5 h-5 text-white/85 shrink-0 mt-0.5" />
            </div>

            <PWAInstallButton />
          </div>

          {/* Font card: Buka Mono */}
          <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Шрифт · Buka Mono</h2>
                <p className="mt-1 text-xs text-white/74 leading-relaxed">
                  {customFontName
                    ? `Активен загруженный файл: ${customFontName}`
                    : 'Во всём приложении задан Buka Mono (с автоматическим кириллическим запасным PT Mono). Если у тебя есть файл BukaMono.ttf или .otf, загрузи его сюда — он сохранится локально.'}
                </p>
              </div>
              <Type className="w-5 h-5 text-white/80 shrink-0 mt-0.5" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fontInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2 rounded-2xl glass-tile text-xs font-semibold text-white flex items-center justify-center gap-2 text-center leading-tight cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>{customFontName ? 'Заменить шрифт' : 'Загрузить Buka Mono'}</span>
              </button>
              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                onChange={handleFontUpload}
                className="hidden"
              />
              {customFontName && (
                <button
                  type="button"
                  onClick={() => {
                    clearStoredBukaMono();
                    onFontNameChange(null);
                    onNotifyToast('Загруженный файл шрифта сброшен.');
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/12 hover:bg-white/20 text-xs text-white/85 transition cursor-pointer"
                >
                  Сбросить
                </button>
              )}
            </div>
          </div>

          <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Личные данные и копии</h2>
              <p className="mt-1 text-xs text-white/74 leading-relaxed">
                Никакой регистрации — все препараты, заметки и журнал хранятся локально в вашем телефоне.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  exportBackupJSON({ medications, logs, checkIns, notes, reminders })
                }
                className="min-h-[44px] px-4 py-2.5 rounded-2xl glass-tile text-xs font-semibold text-white flex items-center justify-center gap-2 text-center leading-tight cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Сохранить копию</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl glass-tile text-xs font-semibold text-white flex items-center justify-center gap-2 text-center leading-tight cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Восстановить</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                exportJournalCSV(medications, logs, checkIns, reminders.showGramsEquivalent)
              }
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/14 hover:bg-white/22 text-xs font-semibold text-white flex items-center justify-center gap-2 text-center leading-snug transition cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Выгрузить журнал для врача (CSV)</span>
            </button>

            <div className="pt-3 border-t border-white/14">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="min-h-[40px] text-xs font-medium text-[#FFD3C5] hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Очистить все записи и начать с нуля</span>
                </button>
              ) : (
                <div className="rounded-2xl bg-[#D96A55]/26 border border-[#FFB8A8]/35 p-3.5 space-y-2.5">
                  <p className="text-xs text-white">
                    Удалить текущие препараты и очистить журнал? Это действие нельзя отменить.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetAllData();
                        setConfirmReset(false);
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white text-[#8F2E1E] text-xs font-semibold cursor-pointer"
                    >
                      Да, очистить
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/15 text-white text-xs font-medium cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
});
