import React, { useState } from 'react';
import { Download, Share, PlusSquare, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = React.memo(({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'min-h-[40px] px-3 py-2 rounded-2xl glass-tile text-[11px] font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer'
            : 'w-full min-h-[48px] px-4 py-3 rounded-2xl bg-white text-[#1E2538] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 text-center leading-snug shadow-sm hover:bg-white/92 active:scale-[0.99] transition cursor-pointer'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Установить' : 'Установить на телефон'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={
          compact
            ? 'min-h-[40px] px-3 py-2 rounded-2xl glass-tile text-[11px] font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer'
            : 'w-full min-h-[48px] px-4 py-3 rounded-2xl bg-white/22 border border-white/30 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 text-center leading-snug hover:bg-white/30 active:scale-[0.99] transition cursor-pointer'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>
          {compact
            ? 'На экран'
            : isIOS
            ? 'Установить на iPhone'
            : 'Добавить на экран'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#182032]/68 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="animate-modal-in w-full max-w-md pearl-sheet rounded-3xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[#1D2436]">
                  Установить «Бойцовский клуб» на телефон
                </h3>
                <p className="mt-1 text-sm text-[#546078]">
                  Приложение откроется на весь экран без строки браузера и будет работать офлайн.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Закрыть"
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-full text-[#546078] hover:bg-black/5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-[#2A3348]">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#EEF1F7] flex items-center justify-center shrink-0 text-[#49618C]">
                  <Share className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-semibold text-[#1D2436]">iPhone (Safari)</p>
                  <p className="mt-0.5 text-[#546078] leading-relaxed">
                    Нажмите «Поделиться» в нижней панели Safari, прокрутите вниз и выберите «На экран «Домой»».
                  </p>
                </div>
              </div>

              <div className="border-t border-black/8 pt-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#EEF1F7] flex items-center justify-center shrink-0 text-[#49618C]">
                  <PlusSquare className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-semibold text-[#1D2436]">Android (Chrome)</p>
                  <p className="mt-0.5 text-[#546078] leading-relaxed">
                    Откройте меню браузера (три точки в углу) и нажмите «Установить приложение» или «Добавить на гл. экран».
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[46px] rounded-2xl bg-[#27324C] text-white font-semibold text-sm hover:bg-[#1E273D] transition cursor-pointer"
            >
              Понятно
            </button>
          </div>
        </div>
      )}
    </>
  );
});

export const OfflineIndicator: React.FC = React.memo(() => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-2xl bg-[#20293E]/96 border border-white/20 px-4 py-2 text-xs font-medium text-white shadow-lg text-center leading-snug"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FFD29B] shrink-0" />
      <span>Офлайн-режим · данные сохраняются на телефоне</span>
    </div>
  );
});
