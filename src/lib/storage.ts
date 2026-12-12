import { BoardNote, DailyCheckIn, IntakeLog, Medication, ReminderSettings } from '../types';
import { createInitialSeedData, formatDose } from './schedule';

const STORAGE_KEY = 'teplo_meds_state_v1';
const CUSTOM_FONT_KEY = 'teplo_custom_buka_mono_v1';

export interface PersistedState {
  medications: Medication[];
  logs: Record<string, IntakeLog>;
  checkIns: Record<string, DailyCheckIn>;
  notes: BoardNote[];
  reminders: ReminderSettings;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  soundEnabled: true,
  showGramsEquivalent: true,
  snoozeMinutes: 15,
  advanceMinutes: 0,
};

function createInitialNotes(): BoardNote[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'note-welcome',
      title: 'Вопросы к врачу',
      content: 'Обсудить самочувствие после перехода на 50 мг и качество сна в первые две недели.',
      tint: 'peach',
      pinned: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.medications)) {
        return {
          medications: parsed.medications,
          logs: parsed.logs ?? {},
          checkIns: parsed.checkIns ?? {},
          notes: Array.isArray(parsed.notes) ? parsed.notes : createInitialNotes(),
          reminders: {
            ...DEFAULT_REMINDER_SETTINGS,
            ...(parsed.reminders ?? {}),
          },
        };
      }
    }
  } catch {
    // Fallback to seed data if storage is unavailable or corrupted
  }

  const seed = createInitialSeedData();
  return {
    medications: seed.medications,
    logs: seed.logs,
    checkIns: seed.checkIns,
    notes: createInitialNotes(),
    reminders: DEFAULT_REMINDER_SETTINGS,
  };
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in private browsing modes
  }
}

export interface StoredFontMeta {
  fileName: string;
  dataUrl: string;
}

export async function applyStoredBukaMono(): Promise<string | null> {
  try {
    const raw = localStorage.getItem(CUSTOM_FONT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredFontMeta;
    if (!parsed.dataUrl) return null;
    const face = new FontFace('Buka Mono', `url(${parsed.dataUrl})`, {
      weight: '100 900',
      style: 'normal',
    });
    await face.load();
    document.fonts.add(face);
    return parsed.fileName;
  } catch {
    return null;
  }
}

export async function saveAndApplyBukaMono(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Не удалось прочитать файл шрифта'));
    reader.readAsDataURL(file);
  });

  const face = new FontFace('Buka Mono', `url(${dataUrl})`, {
    weight: '100 900',
    style: 'normal',
  });
  await face.load();
  document.fonts.add(face);

  try {
    localStorage.setItem(
      CUSTOM_FONT_KEY,
      JSON.stringify({ fileName: file.name, dataUrl } satisfies StoredFontMeta)
    );
  } catch {
    // Font still active in current session even if localStorage quota exceeded
  }
  return file.name;
}

export function clearStoredBukaMono(): void {
  try {
    localStorage.removeItem(CUSTOM_FONT_KEY);
  } catch {
    // ignore
  }
}

/** Soft, non-jarring harmonic chime via Web Audio API */
export function playGentleChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 soft major triad
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.85);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.9);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // AudioContext might be blocked until user interaction
  }
}

const REMINDER_ROTATION_KEY = 'fight_club_reminder_rotation_v1';

export const FIGHT_CLUB_REMINDERS = [
  'Первое правило бойцовского клуба: ты пьешь таблетки вовремя.',
  'Твой мозг пытается тебя кинуть. Не ведись, выпей таблетку.',
  'Это твоя жизнь, и она становится на одну таблетку ближе к норме.',
] as const;

export const FIGHT_CLUB_REPEAT_REMINDER =
  'Проект „Разгром“ твоей кукухи начнется через 5 минут, если не примешь.';

/** Returns the next alternating primary reminder text and advances the persisted counter */
export function getNextFightClubReminder(): string {
  let idx = 0;
  try {
    const raw = localStorage.getItem(REMINDER_ROTATION_KEY);
    if (raw !== null) {
      const parsed = parseInt(raw, 10);
      if (!isNaN(parsed) && parsed >= 0) idx = parsed;
    }
    localStorage.setItem(REMINDER_ROTATION_KEY, String((idx + 1) % FIGHT_CLUB_REMINDERS.length));
  } catch {
    // fallback if storage is unavailable
  }
  return FIGHT_CLUB_REMINDERS[idx % FIGHT_CLUB_REMINDERS.length];
}

export function isIOSNonStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIOS && !isStandalone;
}

export type SafeNotificationPermission =
  | NotificationPermission
  | 'unsupported'
  | 'ios-needs-home-screen';

export function getNotificationPermissionState(): SafeNotificationPermission {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIOSNonStandalone() && !('Notification' in window)) {
    return 'ios-needs-home-screen';
  }
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

/** Safely requests notification permission across modern Promise and legacy Safari callback APIs */
export async function requestNotificationPermissionSafely(): Promise<SafeNotificationPermission> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIOSNonStandalone() && !('Notification' in window)) {
    return 'ios-needs-home-screen';
  }
  if (!('Notification' in window)) return 'unsupported';

  try {
    const result = await new Promise<NotificationPermission>((resolve, reject) => {
      try {
        const maybePromise = Notification.requestPermission((perm) => resolve(perm));
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve).catch(reject);
        }
      } catch (err) {
        reject(err);
      }
    });
    return result;
  } catch {
    return Notification.permission;
  }
}

export interface NotificationDeliveryResult {
  delivered: boolean;
  via: 'service-worker' | 'window' | 'none';
  reason?: string;
}

/**
 * Send native notification reliably on Android Chrome, iOS 16.4+ PWA, and Desktop.
 * Android Chrome throws TypeError on `new Notification()` and requires ServiceWorkerRegistration.showNotification().
 */
export async function sendBrowserNotification(
  title: string,
  body: string,
  tag?: string
): Promise<NotificationDeliveryResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      delivered: false,
      via: 'none',
      reason: isIOSNonStandalone() ? 'ios-needs-home-screen' : 'unsupported',
    };
  }
  if (Notification.permission !== 'granted') {
    return { delivered: false, via: 'none', reason: Notification.permission };
  }

  const notifTag = tag ?? `fight-club-reminder-${Date.now()}`;
  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: notifTag,
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200],
  };

  // 1. Prefer ServiceWorkerRegistration.showNotification (mandatory on Android Chrome & iOS PWA)
  if ('serviceWorker' in navigator) {
    try {
      const existingReg = await navigator.serviceWorker.getRegistration();
      const reg =
        existingReg ??
        (await Promise.race<ServiceWorkerRegistration | undefined>([
          navigator.serviceWorker.ready,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500)),
        ]));
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return { delivered: true, via: 'service-worker' };
      }
    } catch {
      // Fall through to window Notification fallback
    }
  }

  // 2. Fallback to standard Window Notification (Desktop browsers without active SW)
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: notifTag,
    });
    return { delivered: true, via: 'window' };
  } catch (err) {
    return {
      delivered: false,
      via: 'none',
      reason: err instanceof Error ? err.message : 'blocked',
    };
  }
}

/** Generate .ics file so iOS/Android native Calendar rings even when browser/app is closed */
export function exportPhoneCalendarRemindersICS(
  medications: Medication[],
  showGrams: boolean
): number {
  const activeMeds = medications.filter((m) => m.isActive && m.times.length > 0);
  if (activeMeds.length === 0) return 0;

  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const stamp = `${y}${m}${d}T${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}00`;

  const escapeICS = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FightClub//MedicationReminders//RU',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Бойцовский клуб — Приём',
  ];

  let eventCount = 0;
  activeMeds.forEach((med) => {
    const dailyDose =
      med.doseLock?.isLocked
        ? med.doseLock.lockedDose
        : med.scheduleMode === 'titration' && med.titrationSteps.length > 0
        ? med.titrationSteps[0].dailyDose
        : med.fixedDailyDose;
    const perSlot = dailyDose / Math.max(1, med.times.length);
    const doseStr = formatDose(perSlot, med.unit, showGrams);

    med.times.forEach((time) => {
      const [hh, mm] = time.split(':');
      const phrase = FIGHT_CLUB_REMINDERS[eventCount % FIGHT_CLUB_REMINDERS.length];
      eventCount += 1;

      const dtStart = `${y}${m}${d}T${(hh || '09').padStart(2, '0')}${(mm || '00').padStart(
        2,
        '0'
      )}00`;
      const endMin = Number(mm || '0') + 10;
      const endH = (Number(hh || '9') + Math.floor(endMin / 60)) % 24;
      const endM = endMin % 60;
      const dtEnd = `${y}${m}${d}T${String(endH).padStart(2, '0')}${String(endM).padStart(
        2,
        '0'
      )}00`;

      lines.push(
        'BEGIN:VEVENT',
        `UID:${med.id}-${time.replace(':', '')}-${eventCount}@fightclub.app`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        'RRULE:FREQ=DAILY',
        `SUMMARY:${escapeICS(`Бойцовский клуб · ${med.name} (${doseStr})`)}`,
        `DESCRIPTION:${escapeICS(phrase)}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeICS(`${phrase} (${med.name} · ${doseStr})`)}`,
        'TRIGGER:PT0M',
        'END:VALARM',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeICS(FIGHT_CLUB_REPEAT_REMINDER)}`,
        'TRIGGER:PT5M',
        'END:VALARM',
        'END:VEVENT'
      );
    });
  });

  lines.push('END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fight-club-reminders.ics';
  link.click();
  URL.revokeObjectURL(url);
  return eventCount;
}

/** Export journal to CSV for doctor / psychiatrist review */
export function exportJournalCSV(
  medications: Medication[],
  logs: Record<string, IntakeLog>,
  checkIns: Record<string, DailyCheckIn>,
  showGrams: boolean
): void {
  const medMap = new Map(medications.map((m) => [m.id, m]));
  const rows = Object.values(logs).sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    return cmp !== 0 ? cmp : b.scheduledTime.localeCompare(a.scheduledTime);
  });

  const statusLabel: Record<string, string> = {
    taken: 'Принято',
    skipped: 'Пропущено',
    snoozed: 'Отложено',
  };

  const header = ['Дата', 'Время по плану', 'Фактическое время', 'Препарат', 'Доза', 'Статус', 'Заметка', 'Самочувствие'];
  const csvLines = [header.join(';')];

  for (const log of rows) {
    const med = medMap.get(log.medicationId);
    const checkIn = checkIns[log.date];
    const line = [
      log.date,
      log.scheduledTime,
      log.actualTime ?? '',
      med?.name ?? 'Удалённый препарат',
      formatDose(log.doseTaken, log.unit, showGrams),
      statusLabel[log.status] ?? log.status,
      (log.note ?? '').replace(/;/g, ','),
      checkIn ? `${checkIn.mood}: ${checkIn.note.replace(/;/g, ',')}` : '',
    ];
    csvLines.push(line.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';'));
  }

  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fight-club-journal-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Export full JSON backup */
export function exportBackupJSON(state: PersistedState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fight-club-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
