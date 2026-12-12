import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Clock,
  Pill,
  Plus,
  Settings,
  StickyNote,
  Sun,
  Check,
  X,
} from 'lucide-react';
import {
  ActiveTab,
  BoardNote,
  IntakeLog,
  Medication,
  MoodState,
  NoteTint,
  ReminderSettings,
  ScheduledDoseInstance,
} from './types';
import {
  addDays,
  diffDays,
  extendCurrentStep,
  formatDose,
  formatTabletCount,
  getScheduledDosesForDate,
  timeToMinutes,
  toDateKey,
  toTimeHHMM,
} from './lib/schedule';
import {
  applyStoredBukaMono,
  FIGHT_CLUB_REPEAT_REMINDER,
  getNextFightClubReminder,
  loadPersistedState,
  PersistedState,
  playGentleChime,
  savePersistedState,
  sendBrowserNotification,
} from './lib/storage';
import {
  ensurePrivateGitHubDbRepo,
  fetchGitHubAuthUrl,
  fetchGitHubConfig,
  fetchGitHubRepos,
  fetchGitHubSession,
  GitHubRepoInfo,
  GitHubSyncPrefs,
  GitHubUserInfo,
  loadGitHubSyncPrefs,
  loadStateFromGitHub,
  logoutGitHub,
  saveGitHubSyncPrefs,
  saveStateToGitHub,
  setGitHubSessionToken,
} from './lib/githubSync';
import { TodayView } from './components/TodayView';
import { CourseView } from './components/CourseView';
import { NotesBoardView } from './components/NotesBoardView';
import { JournalView } from './components/JournalView';
import { SettingsView } from './components/SettingsView';
import { MedicationModal } from './components/MedicationModal';
import { DoseLockModal } from './components/DoseLockModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'today', label: 'Сегодня', icon: Sun },
  { id: 'course', label: 'Курс', icon: Pill },
  { id: 'notes', label: 'Заметки', icon: StickyNote },
  { id: 'journal', label: 'Журнал', icon: CalendarDays },
  { id: 'settings', label: 'Настройки', icon: Settings },
];

export default function App() {
  const [state, setState] = useState<PersistedState>(() => loadPersistedState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string>(() => toDateKey(new Date()));

  // Modals
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<Medication | null>(null);
  const [lockModalTarget, setLockModalTarget] = useState<{
    med: Medication;
    dose: number;
  } | null>(null);

  // Subtle toast & live due reminder
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [customFontName, setCustomFontName] = useState<string | null>(null);
  const [dismissedBannerKeys, setDismissedBannerKeys] = useState<Record<string, boolean>>({});
  const [bannerMessages, setBannerMessages] = useState<Record<string, string>>({});
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const repeatedKeysRef = useRef<Set<string>>(new Set());
  const hasMountedRef = useRef(false);
  const skipNextGitHubSyncRef = useRef(false);
  const remoteShaRef = useRef<string | undefined>(undefined);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  // GitHub cloud backup / database sync state
  const [githubConfigured, setGithubConfigured] = useState(false);
  const [githubCallbackUrl, setGithubCallbackUrl] = useState('');
  const [githubUser, setGithubUser] = useState<GitHubUserInfo | null>(null);
  const [githubRepos, setGithubRepos] = useState<GitHubRepoInfo[]>([]);
  const [githubPrefs, setGithubPrefs] = useState<GitHubSyncPrefs | null>(() =>
    loadGitHubSyncPrefs()
  );
  const [githubSyncing, setGithubSyncing] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [hasRemoteBackupToRestore, setHasRemoteBackupToRestore] = useState(false);

  // Restore user-uploaded Buka Mono font if present
  useEffect(() => {
    void applyStoredBukaMono().then((name) => {
      if (name) setCustomFontName(name);
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Persist GitHub repo selection preferences (no tokens stored in localStorage)
  useEffect(() => {
    saveGitHubSyncPrefs(githubPrefs);
  }, [githubPrefs]);

  // Helper: sync current state snapshot to the selected GitHub repository
  const performGitHubSync = useCallback(
    async (
      targetPrefs: GitHubSyncPrefs,
      dataToSave: PersistedState,
      silent = true
    ): Promise<boolean> => {
      setGithubSyncing(true);
      setGithubError(null);
      try {
        const res = await saveStateToGitHub(
          targetPrefs.owner,
          targetPrefs.repo,
          dataToSave,
          remoteShaRef.current
        );
        if (res.sha) remoteShaRef.current = res.sha;
        setHasRemoteBackupToRestore(false);
        setGithubPrefs((prev) =>
          prev && prev.owner === targetPrefs.owner && prev.repo === targetPrefs.repo
            ? { ...prev, lastSyncedAt: res.updatedAt }
            : prev
        );
        if (!silent) {
          showToast(`Данные сохранены в GitHub (${targetPrefs.fullName})`);
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Ошибка синхронизации с GitHub';
        setGithubError(msg);
        if (!silent) showToast(msg);
        return false;
      } finally {
        setGithubSyncing(false);
      }
    },
    [showToast]
  );

  // Initialize GitHub OAuth config & existing session on load
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [cfg, sess] = await Promise.all([
          fetchGitHubConfig(),
          fetchGitHubSession(),
        ]);
        if (cancelled) return;
        setGithubConfigured(cfg.configured);
        setGithubCallbackUrl(cfg.callbackUrl);
        if (sess.authenticated && sess.user) {
          setGithubUser(sess.user);
          try {
            const repos = await fetchGitHubRepos();
            if (!cancelled) setGithubRepos(repos);
          } catch {
            // ignore transient repo list failure
          }
        }
      } catch {
        // Offline or server unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for OAuth popup postMessage completion
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      const isAllowedOrigin =
        origin === window.location.origin ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost');
      if (!isAllowedOrigin) return;

      const payload = event.data as
        | { type?: string; sessionToken?: string; user?: GitHubUserInfo; error?: string }
        | undefined;
      if (!payload || typeof payload.type !== 'string') return;

      if (payload.type === 'GITHUB_OAUTH_ERROR') {
        const msg = payload.error || 'Не удалось подключить GitHub';
        setGithubError(msg);
        showToast(msg);
        return;
      }

      if (payload.type === 'GITHUB_OAUTH_SUCCESS' && payload.sessionToken && payload.user) {
        setGitHubSessionToken(payload.sessionToken);
        setGithubUser(payload.user);
        setGithubError(null);
        showToast(`GitHub подключён (@${payload.user.login})`);

        void (async () => {
          try {
            // Ensure private DB repo exists & load user's repo list
            const ensured = await ensurePrivateGitHubDbRepo('fight-club-meds-db');
            const repos = await fetchGitHubRepos().catch(() => [ensured.repo]);
            setGithubRepos(repos);

            const nextPrefs: GitHubSyncPrefs = {
              owner: ensured.repo.owner,
              repo: ensured.repo.name,
              fullName: ensured.repo.fullName,
              isPrivate: ensured.repo.isPrivate,
              autoSync: true,
            };
            setGithubPrefs(nextPrefs);

            // Check whether a saved DB file already exists in this repo
            const remote = await loadStateFromGitHub(nextPrefs.owner, nextPrefs.repo);
            if (remote.exists && remote.data) {
              remoteShaRef.current = remote.sha;
              setHasRemoteBackupToRestore(true);
              showToast('Найдена база в GitHub — можно загрузить её в Настройках');
            } else {
              // First-time setup: immediately commit current app state into the new private repo
              await performGitHubSync(nextPrefs, latestStateRef.current, false);
            }
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'Не удалось настроить репозиторий GitHub';
            setGithubError(msg);
            showToast(msg);
          }
        })();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [performGitHubSync, showToast]);

  // Debounced localStorage persistence + real-time auto-sync to GitHub on every change
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const localTimer = window.setTimeout(() => {
      savePersistedState(state);
    }, 150);

    let githubTimer: number | undefined;
    if (skipNextGitHubSyncRef.current) {
      skipNextGitHubSyncRef.current = false;
    } else if (githubUser && githubPrefs?.autoSync && !hasRemoteBackupToRestore) {
      githubTimer = window.setTimeout(() => {
        if (navigator.onLine) {
          void performGitHubSync(githubPrefs, latestStateRef.current, true);
        }
      }, 1200);
    }

    return () => {
      window.clearTimeout(localTimer);
      if (githubTimer !== undefined) window.clearTimeout(githubTimer);
    };
  }, [state, githubUser, githubPrefs?.owner, githubPrefs?.repo, githubPrefs?.autoSync, hasRemoteBackupToRestore, performGitHubSync]);

  // Auto-retry GitHub sync when phone returns online after an error
  useEffect(() => {
    const onOnline = () => {
      if (githubUser && githubPrefs?.autoSync && githubError && !hasRemoteBackupToRestore) {
        void performGitHubSync(githubPrefs, latestStateRef.current, true);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [githubUser, githubPrefs, githubError, hasRemoteBackupToRestore, performGitHubSync]);

  // Flush pending state immediately if user switches away or closes app
  useEffect(() => {
    const flush = () => savePersistedState(latestStateRef.current);
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  // Minute-precise clock sync: only re-render when the minute actually changes (12x fewer renders)
  useEffect(() => {
    const syncClock = () => {
      const fresh = new Date();
      setNow((prev) =>
        Math.floor(fresh.getTime() / 60_000) === Math.floor(prev.getTime() / 60_000)
          ? prev
          : fresh
      );
    };
    const id = window.setInterval(syncClock, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncClock);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncClock);
    };
  }, []);

  const todayKey = toDateKey(now);
  const todayScheduled = useMemo(
    () => getScheduledDosesForDate(state.medications, state.logs, todayKey),
    [state.medications, state.logs, todayKey]
  );

  // Determine if any dose is currently due (or snooze expired) and how many minutes passed
  const dueDoseState = useMemo(() => {
    if (!state.reminders.enabled) return null;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    for (const inst of todayScheduled) {
      if (dismissedBannerKeys[inst.key]) continue;
      if (inst.log?.status === 'taken' || inst.log?.status === 'skipped') continue;
      const targetTime =
        inst.log?.status === 'snoozed' && inst.log.snoozedUntil
          ? inst.log.snoozedUntil
          : inst.scheduledTime;
      const diff = nowMin - timeToMinutes(targetTime);
      if (diff >= 0 && diff <= 180) {
        return { inst, minutesLate: diff };
      }
    }
    return null;
  }, [todayScheduled, now, state.reminders.enabled, dismissedBannerKeys]);

  const dueDose = dueDoseState?.inst ?? null;
  const dueMinutesLate = dueDoseState?.minutesLate ?? 0;

  // Fire native Service Worker notification + gentle chime on due time AND repeat after 5 min if ignored
  useEffect(() => {
    if (!dueDose || !state.reminders.enabled) return;
    const triggerBase =
      dueDose.log?.status === 'snoozed' && dueDose.log.snoozedUntil
        ? `${dueDose.key}__snooze__${dueDose.log.snoozedUntil}`
        : dueDose.key;

    const doseText = formatDose(
      dueDose.doseForSlot,
      dueDose.medication.unit,
      state.reminders.showGramsEquivalent
    );
    const tab = formatTabletCount(dueDose.doseForSlot, dueDose.medication.tabletStrength);
    const medDetails = `${dueDose.medication.name} · ${doseText}${tab ? ` (${tab})` : ''}`;

    // 1. Primary alternating notification
    if (!notifiedKeysRef.current.has(triggerBase)) {
      notifiedKeysRef.current.add(triggerBase);
      const phrase = getNextFightClubReminder();
      setBannerMessages((prev) => ({ ...prev, [triggerBase]: phrase }));

      void sendBrowserNotification(
        `Бойцовский клуб · ${dueDose.medication.name}`,
        `${phrase}\n${medDetails} · ${dueDose.scheduledTime}`,
        triggerBase
      );
      if (state.reminders.soundEnabled) {
        playGentleChime();
      }
    }

    // 2. Follow-up repeat notification if ignored for 5+ minutes
    const repeatKey = `${triggerBase}__repeat`;
    if (dueMinutesLate >= 5 && !repeatedKeysRef.current.has(repeatKey)) {
      repeatedKeysRef.current.add(repeatKey);
      setBannerMessages((prev) => ({
        ...prev,
        [triggerBase]: FIGHT_CLUB_REPEAT_REMINDER,
      }));

      void sendBrowserNotification(
        `Бойцовский клуб · Повторное напоминание`,
        `${FIGHT_CLUB_REPEAT_REMINDER}\n${medDetails}`,
        repeatKey
      );
      if (state.reminders.soundEnabled) {
        playGentleChime();
      }
    }
  }, [dueDose, dueMinutesLate, state.reminders]);

  // Dose actions
  const handleMarkTaken = useCallback(
    (inst: ScheduledDoseInstance, note?: string) => {
      const actualTime = toTimeHHMM(new Date());
      setState((prev) => {
        const alreadyTaken = prev.logs[inst.key]?.status === 'taken';
        const nextLog: IntakeLog = {
          id: inst.key,
          medicationId: inst.medication.id,
          date: inst.date,
          scheduledTime: inst.scheduledTime,
          doseTaken: inst.doseForSlot,
          unit: inst.medication.unit,
          status: 'taken',
          actualTime,
          note,
        };

        // Decrement stock cleanly if not already taken
        const nextMeds = alreadyTaken
          ? prev.medications
          : prev.medications.map((m) => {
              if (m.id !== inst.medication.id || m.stockCount === undefined) return m;
              const usedTablets =
                m.tabletStrength && m.tabletStrength > 0
                  ? Math.max(0.25, Math.round((inst.doseForSlot / m.tabletStrength) * 4) / 4)
                  : 1;
              return {
                ...m,
                stockCount: Math.max(0, Math.round((m.stockCount - usedTablets) * 100) / 100),
              };
            });

        return {
          ...prev,
          medications: nextMeds,
          logs: {
            ...prev.logs,
            [inst.key]: nextLog,
          },
        };
      });
      showToast(`${inst.medication.name} отмечен в ${actualTime}`);
    },
    [showToast]
  );

  const handleMarkSkipped = useCallback(
    (inst: ScheduledDoseInstance, note?: string) => {
      setState((prev) => ({
        ...prev,
        logs: {
          ...prev.logs,
          [inst.key]: {
            id: inst.key,
            medicationId: inst.medication.id,
            date: inst.date,
            scheduledTime: inst.scheduledTime,
            doseTaken: inst.doseForSlot,
            unit: inst.medication.unit,
            status: 'skipped',
            note,
          },
        },
      }));
      showToast(`${inst.medication.name}: отмечен пропуск`);
    },
    [showToast]
  );

  const handleSnooze = useCallback(
    (inst: ScheduledDoseInstance) => {
      const target = new Date(Date.now() + state.reminders.snoozeMinutes * 60_000);
      const snoozedUntil = toTimeHHMM(target);
      setState((prev) => ({
        ...prev,
        logs: {
          ...prev.logs,
          [inst.key]: {
            id: inst.key,
            medicationId: inst.medication.id,
            date: inst.date,
            scheduledTime: inst.scheduledTime,
            doseTaken: inst.doseForSlot,
            unit: inst.medication.unit,
            status: 'snoozed',
            snoozedUntil,
          },
        },
      }));
      showToast(`Напомним о «${inst.medication.name}» в ${snoozedUntil}`);
    },
    [state.reminders.snoozeMinutes, showToast]
  );

  const handleUndoLog = useCallback(
    (logId: string) => {
      setState((prev) => {
        const existing = prev.logs[logId];
        if (!existing) return prev;
        const nextLogs = { ...prev.logs };
        delete nextLogs[logId];

        // Restore stock if reverting a taken log
        const nextMeds =
          existing.status === 'taken'
            ? prev.medications.map((m) => {
                if (m.id !== existing.medicationId || m.stockCount === undefined) return m;
                const usedTablets =
                  m.tabletStrength && m.tabletStrength > 0
                    ? Math.max(0.25, Math.round((existing.doseTaken / m.tabletStrength) * 4) / 4)
                    : 1;
                return {
                  ...m,
                  stockCount: Math.round((m.stockCount + usedTablets) * 100) / 100,
                };
              })
            : prev.medications;

        return {
          ...prev,
          medications: nextMeds,
          logs: nextLogs,
        };
      });
      showToast('Отметка сброшена');
    },
    [showToast]
  );

  // Medication CRUD & Titration management
  const handleSaveMedication = useCallback(
    (med: Medication) => {
      setState((prev) => {
        const exists = prev.medications.some((m) => m.id === med.id);
        return {
          ...prev,
          medications: exists
            ? prev.medications.map((m) => (m.id === med.id ? med : m))
            : [...prev.medications, med],
        };
      });
      showToast(`Препарат «${med.name}» сохранён`);
    },
    [showToast]
  );

  const handleDeleteMedication = useCallback(
    (medId: string) => {
      setState((prev) => ({
        ...prev,
        medications: prev.medications.filter((m) => m.id !== medId),
      }));
      showToast('Препарат удалён из курса');
    },
    [showToast]
  );

  const handleToggleActive = useCallback((medId: string) => {
    setState((prev) => ({
      ...prev,
      medications: prev.medications.map((m) =>
        m.id === medId ? { ...m, isActive: !m.isActive } : m
      ),
    }));
  }, []);

  const handleAdjustStock = useCallback((medId: string, delta: number) => {
    setState((prev) => ({
      ...prev,
      medications: prev.medications.map((m) => {
        if (m.id !== medId) return m;
        const curr = m.stockCount ?? 0;
        return { ...m, stockCount: Math.max(0, Math.round((curr + delta) * 100) / 100) };
      }),
    }));
  }, []);

  const handleLockDose = useCallback(
    (medId: string, lockedDose: number, note?: string) => {
      const lockDate = toDateKey(new Date());
      setState((prev) => ({
        ...prev,
        medications: prev.medications.map((m) =>
          m.id === medId
            ? {
                ...m,
                doseLock: {
                  isLocked: true,
                  lockedDose,
                  lockedAt: lockDate,
                  note,
                },
              }
            : m
        ),
      }));
      showToast('Доза зафиксирована — авто-повышения остановлены');
    },
    [showToast]
  );

  const handleUnlockDose = useCallback(
    (medId: string, shiftFromToday: boolean) => {
      const today = toDateKey(new Date());
      setState((prev) => ({
        ...prev,
        medications: prev.medications.map((m) => {
          if (m.id !== medId) return m;
          let nextSteps = m.titrationSteps;
          if (shiftFromToday && m.doseLock?.lockedAt && m.titrationSteps.length > 0) {
            const lockedDays = Math.max(0, diffDays(m.doseLock.lockedAt, today));
            if (lockedDays > 0) {
              nextSteps = m.titrationSteps.map((step) => {
                if (step.startDate >= m.doseLock!.lockedAt) {
                  return {
                    ...step,
                    startDate: addDays(step.startDate, lockedDays),
                    endDate: step.endDate ? addDays(step.endDate, lockedDays) : undefined,
                  };
                }
                if (step.endDate && step.endDate >= m.doseLock!.lockedAt) {
                  return {
                    ...step,
                    endDate: addDays(step.endDate, lockedDays),
                  };
                }
                return step;
              });
            }
          }
          return {
            ...m,
            titrationSteps: nextSteps,
            doseLock: undefined,
          };
        }),
      }));
      showToast('Фиксация снята · календарь титрации активен');
    },
    [showToast]
  );

  const handleExtendStep = useCallback(
    (medId: string, extraDays: number) => {
      const today = toDateKey(new Date());
      setState((prev) => ({
        ...prev,
        medications: prev.medications.map((m) =>
          m.id === medId ? extendCurrentStep(m, today, extraDays) : m
        ),
      }));
      showToast(`Текущая доза продлена на ${extraDays} дней, график сдвинут`);
    },
    [showToast]
  );

  const handleSaveCheckIn = useCallback(
    (dateKey: string, mood: MoodState, note: string) => {
      setState((prev) => ({
        ...prev,
        checkIns: {
          ...prev.checkIns,
          [dateKey]: { date: dateKey, mood, note },
        },
      }));
    },
    []
  );

  const handleUpdateReminders = useCallback((patch: Partial<ReminderSettings>) => {
    setState((prev) => ({
      ...prev,
      reminders: { ...prev.reminders, ...patch },
    }));
  }, []);

  const handleImportBackup = useCallback((imported: PersistedState) => {
    setState(imported);
  }, []);

  const handleResetAllData = useCallback(() => {
    setState((prev) => ({
      medications: [],
      logs: {},
      checkIns: {},
      notes: [],
      reminders: prev.reminders,
    }));
    showToast('Все записи очищены');
  }, [showToast]);

  const handleSaveNote = useCallback(
    (payload: {
      id?: string;
      title: string;
      content: string;
      tint: NoteTint;
      pinned: boolean;
    }) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        if (payload.id) {
          return {
            ...prev,
            notes: prev.notes.map((n) =>
              n.id === payload.id
                ? {
                    ...n,
                    title: payload.title,
                    content: payload.content,
                    tint: payload.tint,
                    pinned: payload.pinned,
                    updatedAt: nowIso,
                  }
                : n
            ),
          };
        }
        const nextNote: BoardNote = {
          id: `note-${Date.now()}`,
          title: payload.title,
          content: payload.content,
          tint: payload.tint,
          pinned: payload.pinned,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...prev,
          notes: [nextNote, ...prev.notes],
        };
      });
      showToast('Заметка сохранена на доску');
    },
    [showToast]
  );

  const handleDeleteNote = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => n.id !== id),
      }));
      showToast('Заметка удалена');
    },
    [showToast]
  );

  const handleTogglePinNote = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, pinned: !n.pinned } : n
      ),
    }));
  }, []);

  const handleSwitchTab = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    window.scrollTo(0, 0);
  }, []);

  const handleOpenNewMedication = useCallback(() => {
    setEditingMed(null);
    setMedModalOpen(true);
  }, []);

  const handleEditMedication = useCallback((med: Medication) => {
    setEditingMed(med);
    setMedModalOpen(true);
  }, []);

  const handleOpenLockDose = useCallback((med: Medication, dose: number) => {
    setLockModalTarget({ med, dose });
  }, []);

  const handleCloseMedModal = useCallback(() => {
    setMedModalOpen(false);
  }, []);

  const handleCloseLockModal = useCallback(() => {
    setLockModalTarget(null);
  }, []);

  const handleGoToCourse = useCallback(() => {
    setActiveTab('course');
    window.scrollTo(0, 0);
  }, []);

  const handleConnectGitHub = useCallback(async () => {
    try {
      setGithubError(null);
      const authUrl = await fetchGitHubAuthUrl();
      const popup = window.open(authUrl, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        showToast('Разрешите всплывающие окна в браузере, чтобы войти через GitHub');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось открыть вход GitHub';
      setGithubError(msg);
      showToast(msg);
    }
  }, [showToast]);

  const handleDisconnectGitHub = useCallback(async () => {
    await logoutGitHub();
    setGithubUser(null);
    setGithubRepos([]);
    setGithubError(null);
    setHasRemoteBackupToRestore(false);
    remoteShaRef.current = undefined;
    showToast('GitHub отключён');
  }, [showToast]);

  const handleSelectGitHubRepo = useCallback(
    async (fullName: string) => {
      const found = githubRepos.find((r) => r.fullName === fullName);
      if (!found) return;
      remoteShaRef.current = undefined;
      const nextPrefs: GitHubSyncPrefs = {
        owner: found.owner,
        repo: found.name,
        fullName: found.fullName,
        isPrivate: found.isPrivate,
        autoSync: githubPrefs?.autoSync ?? true,
      };
      setGithubPrefs(nextPrefs);
      try {
        const remote = await loadStateFromGitHub(found.owner, found.name);
        if (remote.exists && remote.data) {
          remoteShaRef.current = remote.sha;
          setHasRemoteBackupToRestore(true);
          showToast(`Выбран ${found.fullName} · найдены сохранённые данные`);
        } else {
          setHasRemoteBackupToRestore(false);
          await performGitHubSync(nextPrefs, latestStateRef.current, false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Не удалось проверить репозиторий';
        setGithubError(msg);
        showToast(msg);
      }
    },
    [githubRepos, githubPrefs?.autoSync, performGitHubSync, showToast]
  );

  const handleCreatePrivateGitHubRepo = useCallback(async () => {
    try {
      setGithubSyncing(true);
      setGithubError(null);
      const ensured = await ensurePrivateGitHubDbRepo('fight-club-meds-db');
      const repos = await fetchGitHubRepos().catch(() => [ensured.repo]);
      setGithubRepos(repos);
      remoteShaRef.current = undefined;
      const nextPrefs: GitHubSyncPrefs = {
        owner: ensured.repo.owner,
        repo: ensured.repo.name,
        fullName: ensured.repo.fullName,
        isPrivate: ensured.repo.isPrivate,
        autoSync: true,
      };
      setGithubPrefs(nextPrefs);
      setHasRemoteBackupToRestore(false);
      await performGitHubSync(nextPrefs, latestStateRef.current, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось создать репозиторий';
      setGithubError(msg);
      showToast(msg);
    } finally {
      setGithubSyncing(false);
    }
  }, [performGitHubSync, showToast]);

  const handleToggleGitHubAutoSync = useCallback((enabled: boolean) => {
    setGithubPrefs((prev) => (prev ? { ...prev, autoSync: enabled } : prev));
  }, []);

  const handleSyncNowGitHub = useCallback(async () => {
    if (!githubPrefs) return;
    await performGitHubSync(githubPrefs, latestStateRef.current, false);
  }, [githubPrefs, performGitHubSync]);

  const handleRestoreFromGitHub = useCallback(async () => {
    if (!githubPrefs) return;
    setGithubSyncing(true);
    setGithubError(null);
    try {
      const remote = await loadStateFromGitHub(githubPrefs.owner, githubPrefs.repo);
      if (!remote.exists || !remote.data || !Array.isArray(remote.data.medications)) {
        showToast('В выбранном репозитории ещё нет файла с данными');
        return;
      }
      remoteShaRef.current = remote.sha;
      skipNextGitHubSyncRef.current = true;
      setHasRemoteBackupToRestore(false);
      setState({
        ...remote.data,
        notes: Array.isArray(remote.data.notes) ? remote.data.notes : [],
      });
      setGithubPrefs((prev) =>
        prev ? { ...prev, lastSyncedAt: remote.updatedAt ?? prev.lastSyncedAt } : prev
      );
      showToast('Данные восстановлены из GitHub');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка загрузки из GitHub';
      setGithubError(msg);
      showToast(msg);
    } finally {
      setGithubSyncing(false);
    }
  }, [githubPrefs, showToast]);

  return (
    <div className="relative min-h-dvh flex flex-col">
      <OfflineIndicator />

      {/* DESKTOP TOP BAR: Strict 3-zone contract (Wordmark — 5 clean text nav links — 1 primary CTA) */}
      <header className="hidden md:block relative z-20 border-b border-white/16 bg-white/10 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => handleSwitchTab('today')}
            className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Бойцовский клуб
          </button>

          <nav aria-label="Основная навигация" className="flex items-center gap-7 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSwitchTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-white text-white font-semibold'
                      : 'border-transparent text-white/74 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleOpenNewMedication}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-white text-[#1E2538] text-xs font-semibold flex items-center gap-1.5 hover:bg-white/92 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить препарат</span>
            </button>
          </div>
        </div>
      </header>

      {/* MOBILE COMPACT NON-STICKY HEADER (keeps sticky chrome <= 15% of viewport!) */}
      <header className="md:hidden relative z-20 px-4 pt-3 pb-1 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleSwitchTab('today')}
          className="min-w-0 truncate text-sm sm:text-base font-bold tracking-tight text-white cursor-pointer text-left"
        >
          Бойцовский клуб
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => handleSwitchTab('settings')}
            aria-label="Уведомления и настройки"
            className="min-h-[40px] min-w-[40px] rounded-2xl glass-tile flex items-center justify-center text-white cursor-pointer"
          >
            <Bell className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-3 sm:pt-7 pb-28 md:pb-12">
        {/* Live Due Dose Reminder Banner */}
        {dueDose && (() => {
          const triggerBase =
            dueDose.log?.status === 'snoozed' && dueDose.log.snoozedUntil
              ? `${dueDose.key}__snooze__${dueDose.log.snoozedUntil}`
              : dueDose.key;
          const activePhrase =
            dueMinutesLate >= 5
              ? FIGHT_CLUB_REPEAT_REMINDER
              : bannerMessages[triggerBase] ?? `Пора принять ${dueDose.medication.name}`;

          return (
          <div
            role="alert"
            className="mb-5 rounded-3xl bg-[#FFF6EB]/94 text-[#1E2538] border border-white px-4 sm:px-5 py-3.5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#FBE0CC] text-[#B84B32] flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1D2436]">
                  {activePhrase}
                </p>
                <p className="text-xs text-[#4F5B73] mt-0.5 tabular-nums">
                  {dueDose.medication.name} ·{' '}
                  {formatDose(
                    dueDose.doseForSlot,
                    dueDose.medication.unit,
                    state.reminders.showGramsEquivalent
                  )}
                  {formatTabletCount(dueDose.doseForSlot, dueDose.medication.tabletStrength)
                    ? ` · ${formatTabletCount(
                        dueDose.doseForSlot,
                        dueDose.medication.tabletStrength
                      )}`
                    : ''}
                  {' · '}по плану в {dueDose.scheduledTime}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleMarkTaken(dueDose)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#27324C] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#1C253A] cursor-pointer whitespace-nowrap"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>Принято</span>
              </button>
              <button
                type="button"
                onClick={() => handleSnooze(dueDose)}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#EAEFF7] text-[#27324C] text-xs font-semibold flex items-center gap-1 hover:bg-[#DDE4F1] cursor-pointer whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>+{state.reminders.snoozeMinutes}м</span>
              </button>
              <button
                type="button"
                aria-label="Скрыть напоминание"
                onClick={() =>
                  setDismissedBannerKeys((prev) => ({ ...prev, [dueDose.key]: true }))
                }
                className="min-h-[42px] min-w-[42px] rounded-xl text-[#5F6B84] hover:bg-black/5 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          );
        })()}

        {activeTab === 'today' && (
          <TodayView
            medications={state.medications}
            logs={state.logs}
            checkIns={state.checkIns}
            selectedDate={selectedDate}
            now={now}
            showGramsEquivalent={state.reminders.showGramsEquivalent}
            snoozeMinutes={state.reminders.snoozeMinutes}
            onSelectDate={setSelectedDate}
            onMarkTaken={handleMarkTaken}
            onMarkSkipped={handleMarkSkipped}
            onSnooze={handleSnooze}
            onUndoLog={handleUndoLog}
            onOpenLockDose={handleOpenLockDose}
            onSaveCheckIn={handleSaveCheckIn}
            onAddMedication={handleOpenNewMedication}
            onGoToCourse={handleGoToCourse}
          />
        )}

        {activeTab === 'course' && (
          <CourseView
            medications={state.medications}
            showGramsEquivalent={state.reminders.showGramsEquivalent}
            onAddMedication={handleOpenNewMedication}
            onEditMedication={handleEditMedication}
            onOpenLockDose={handleOpenLockDose}
            onExtendStep={handleExtendStep}
            onToggleActive={handleToggleActive}
            onAdjustStock={handleAdjustStock}
          />
        )}

        {activeTab === 'notes' && (
          <NotesBoardView
            notes={state.notes}
            onSaveNote={handleSaveNote}
            onDeleteNote={handleDeleteNote}
            onTogglePin={handleTogglePinNote}
          />
        )}

        {activeTab === 'journal' && (
          <JournalView
            medications={state.medications}
            logs={state.logs}
            checkIns={state.checkIns}
            showGramsEquivalent={state.reminders.showGramsEquivalent}
            onMarkTaken={handleMarkTaken}
            onUndoLog={handleUndoLog}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            reminders={state.reminders}
            medications={state.medications}
            logs={state.logs}
            checkIns={state.checkIns}
            notes={state.notes}
            customFontName={customFontName}
            onFontNameChange={setCustomFontName}
            onUpdateReminders={handleUpdateReminders}
            onImportBackup={handleImportBackup}
            onResetAllData={handleResetAllData}
            onNotifyToast={showToast}
            githubConfigured={githubConfigured}
            githubCallbackUrl={githubCallbackUrl}
            githubUser={githubUser}
            githubRepos={githubRepos}
            githubPrefs={githubPrefs}
            githubSyncing={githubSyncing}
            githubError={githubError}
            hasRemoteBackupToRestore={hasRemoteBackupToRestore}
            onConnectGitHub={handleConnectGitHub}
            onDisconnectGitHub={handleDisconnectGitHub}
            onSelectGitHubRepo={handleSelectGitHubRepo}
            onCreatePrivateGitHubRepo={handleCreatePrivateGitHubRepo}
            onToggleGitHubAutoSync={handleToggleGitHubAutoSync}
            onSyncNowGitHub={handleSyncNowGitHub}
            onRestoreFromGitHub={handleRestoreFromGitHub}
          />
        )}
      </main>

      {/* MOBILE FIXED BOTTOM TAB BAR (GPU-promoted layer, lightweight frosted backdrop) */}
      <nav
        aria-label="Нижняя навигация"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#4A5E7F]/92 backdrop-blur-md border-t border-white/22 pb-safe transform-gpu"
      >
        <div className="grid grid-cols-5 items-center h-16 max-w-lg mx-auto px-1 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                className={`min-h-[48px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-1 rounded-2xl transition-colors cursor-pointer ${
                  active ? 'text-white font-semibold' : 'text-white/66 hover:text-white/90'
                }`}
              >
                <Icon className={`w-[19px] h-[19px] shrink-0 ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
                <span className="text-[9px] leading-tight tracking-[-0.05em] truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle floating toast feedback */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] rounded-2xl bg-[#1E263A]/96 border border-white/20 px-4 py-2.5 text-xs font-medium text-white shadow-xl text-center leading-snug"
        >
          {toastMsg}
        </div>
      )}

      {/* Modals mounted only when open */}
      {medModalOpen && (
        <MedicationModal
          isOpen={medModalOpen}
          initialMedication={editingMed}
          showGramsEquivalent={state.reminders.showGramsEquivalent}
          onClose={handleCloseMedModal}
          onSave={handleSaveMedication}
          onDelete={handleDeleteMedication}
        />
      )}

      {lockModalTarget && (
        <DoseLockModal
          medication={lockModalTarget.med}
          suggestedDose={lockModalTarget.dose}
          showGramsEquivalent={state.reminders.showGramsEquivalent}
          onClose={handleCloseLockModal}
          onLock={handleLockDose}
          onUnlock={handleUnlockDose}
        />
      )}
    </div>
  );
}
