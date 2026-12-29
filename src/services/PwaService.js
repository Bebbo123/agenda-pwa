/**
 * PwaService.js
 * -----------------------------------------------------------------------------
 * Incapsula le responsabilità legate alla PWA e alla connettività del dispositivo:
 * 1. Registra il Service Worker (`./sw.js`) in modo sicuro.
 * 2. Monitora lo stato della rete (`online` / `offline`) su iPhone e PC,
 *    delegando al controller (`main.js`) lo svuotamento della `OfflineQueue`
 *    e la risincronizzazione con Supabase.
 */

export class PwaService {
  /**
   * @param {Object} [options]
   * @param {Function} [options.onOnline]  - Callback invocata quando torna la rete
   * @param {Function} [options.onOffline] - Callback invocata quando cade la rete
   * @param {import('./OfflineQueue.js').OfflineQueue|null} [options.offlineQueue]
   */
  constructor({ onOnline, onOffline, offlineQueue = null } = {}) {
    this.onOnline = onOnline ?? (() => {});
    this.onOffline = onOffline ?? (() => {});
    this.offlineQueue = offlineQueue;
  }

  /** Avvia la registrazione del Service Worker e gli ascoltatori di rete. */
  init() {
    this.registerServiceWorker();
    this.bindNetworkListeners();
  }

  async registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    // I Service Worker funzionano solo su HTTPS oppure localhost
    const isSecureContext =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    if (!isSecureContext) return;

    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {
        scope: './',
      });
      console.info('[PWA] Service Worker registrato:', registration.scope);
    } catch (error) {
      console.warn('[PWA] Registrazione Service Worker non riuscita:', error);
    }
  }

  bindNetworkListeners() {
    window.addEventListener('online', () => {
      const pending = this.offlineQueue ? this.offlineQueue.getPendingCount() : 0;
      this.onOnline({ pendingCount: pending });
    });

    window.addEventListener('offline', () => {
      const pending = this.offlineQueue ? this.offlineQueue.getPendingCount() : 0;
      this.onOffline({ pendingCount: pending });
    });
  }

  get isOnline() {
    return typeof navigator === 'undefined' ? true : navigator.onLine;
  }
}
