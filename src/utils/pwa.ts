import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const SW_UPDATE_EVENT = 'barcito:sw-waiting';
let waitingWorkerRef: ServiceWorker | null = null;

export function isDevOrPreviewEnvironment(): boolean {
  try {
    if (import.meta.env.DEV) return true;
    if (typeof window === 'undefined') return true;
    const host = window.location.hostname;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.includes('run.app') ||
      host.includes('aistudio') ||
      host.includes('googleusercontent')
    ) {
      return true;
    }
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }
  return false;
}

export function unregisterAppServiceWorkers(): void {
  try {
    if (typeof window === 'undefined') return;
    if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            void reg.unregister().catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
    if ('caches' in window && typeof window.caches.keys === 'function') {
      window.caches
        .keys()
        .then((keys) => {
          for (const key of keys) {
            void window.caches.delete(key).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
  } catch {
    // Never crash startup in restricted iframes
  }
}

export function registerAppServiceWorker(): void {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (isDevOrPreviewEnvironment()) {
      unregisterAppServiceWorkers();
      return;
    }

    window.addEventListener('load', () => {
      try {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .then((registration) => {
            if (registration.waiting) {
              waitingWorkerRef = registration.waiting;
              window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
            }

            registration.addEventListener('updatefound', () => {
              const newWorker = registration.installing;
              if (!newWorker) return;
              newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  waitingWorkerRef = newWorker;
                  window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
                }
              });
            });
          })
          .catch(() => {
            // Ignore registration errors in unsupported/restricted environments
          });
      } catch {
        // Ignore
      }
    });
  } catch {
    // Ignore
  }
}

export function useServiceWorkerUpdate() {
  const [hasUpdate, setHasUpdate] = useState<boolean>(() => Boolean(waitingWorkerRef));

  useEffect(() => {
    if (isDevOrPreviewEnvironment()) return;
    const onWaiting = () => setHasUpdate(true);
    const onControllerChange = () => {
      try {
        window.location.reload();
      } catch {
        // ignore
      }
    };

    try {
      window.addEventListener(SW_UPDATE_EVENT, onWaiting);
      navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);
    } catch {
      return;
    }

    return () => {
      try {
        window.removeEventListener(SW_UPDATE_EVENT, onWaiting);
        navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
      } catch {
        // ignore
      }
    };
  }, []);

  const applyUpdate = useCallback(() => {
    try {
      if (waitingWorkerRef) {
        waitingWorkerRef.postMessage({ type: 'SKIP_WAITING' });
      }
    } catch {
      // ignore
    }
  }, []);

  return { hasUpdate, applyUpdate };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);

  useEffect(() => {
    let standalone = false;
    try {
      standalone =
        window.matchMedia?.('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    } catch {
      standalone = false;
    }
    setIsInstalled(standalone);

    try {
      const ua = (window.navigator.userAgent || '').toLowerCase();
      setIsIOS(/iphone|ipad|ipod/.test(ua));
    } catch {
      setIsIOS(false);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    try {
      window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.addEventListener('appinstalled', handleAppInstalled);
    } catch {
      return;
    }

    return () => {
      try {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        window.removeEventListener('appinstalled', handleAppInstalled);
      } catch {
        // ignore
      }
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
