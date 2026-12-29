/**
 * FocusTimer.js
 * -----------------------------------------------------------------------------
 * Gestisce il Focus Timer live agganciato a un TaskBlock ("In corso").
 *
 * Scelta architetturale importante per iPhone/Safari:
 * Invece di fare `remainingSeconds--` ogni secondo (che rallenta o si blocca
 * quando iOS mette Safari in background!), salviamo il timestamp reale di fine
 * (`targetEndMs = Date.now() + remainingSeconds * 1000`) e calcoliamo sempre
 * la differenza rispetto all'orologio di sistema!
 */

export class FocusTimer {
  /**
   * @param {Object} [callbacks]
   * @param {Function} [callbacks.onTick]     - Invocata ogni secondo con lo snapshot aggiornato
   * @param {Function} [callbacks.onComplete] - Invocata quando il timer arriva a 00:00
   */
  constructor({ onTick, onComplete } = {}) {
    this.onTick = onTick ?? (() => {});
    this.onComplete = onComplete ?? (() => {});

    this.blockId = null;
    this.blockTitle = '';
    this.totalSeconds = 0;
    this.remainingSeconds = 0;
    this.targetEndMs = null;
    this.isRunning = false;
    this.isPaused = false;
    this.intervalId = null;
  }

  /**
   * Avvia una sessione di focus su un TaskBlock (di default usa la durata del blocco,
   * oppure una durata personalizzata in minuti).
   */
  start(block, customMinutes = null) {
    this.clearInterval();
    const minutes = customMinutes ?? block.durationMinutes;

    this.blockId = block.id;
    this.blockTitle = block.title;
    this.totalSeconds = Math.max(60, Math.round(minutes * 60));
    this.remainingSeconds = this.totalSeconds;
    this.isRunning = true;
    this.isPaused = false;
    this.targetEndMs = Date.now() + this.remainingSeconds * 1000;

    this.startInterval();
    this.emitTick();
  }

  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.syncRemainingFromClock();
    this.clearInterval();
    this.isPaused = true;
    this.targetEndMs = null;
    this.emitTick();
  }

  resume() {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused = false;
    this.targetEndMs = Date.now() + this.remainingSeconds * 1000;
    this.startInterval();
    this.emitTick();
  }

  stop() {
    this.clearInterval();
    this.blockId = null;
    this.blockTitle = '';
    this.totalSeconds = 0;
    this.remainingSeconds = 0;
    this.targetEndMs = null;
    this.isRunning = false;
    this.isPaused = false;
    this.emitTick();
  }

  startInterval() {
    this.clearInterval();
    this.intervalId = setInterval(() => {
      this.syncRemainingFromClock();
      if (this.remainingSeconds <= 0) {
        const completedBlockId = this.blockId;
        const completedTitle = this.blockTitle;
        this.clearInterval();
        this.isRunning = false;
        this.isPaused = false;
        this.remainingSeconds = 0;
        this.playCompletionChime();
        this.emitTick();
        this.onComplete({ blockId: completedBlockId, blockTitle: completedTitle });
        return;
      }
      this.emitTick();
    }, 1000);
  }

  syncRemainingFromClock() {
    if (!this.targetEndMs) return;
    const diffMs = this.targetEndMs - Date.now();
    this.remainingSeconds = Math.max(0, Math.ceil(diffMs / 1000));
  }

  clearInterval() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /** Emette un doppio tono discreto tramite Web Audio API (zero file audio esterni). */
  playCompletionChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      [523.25, 659.25].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.18 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.18);
        osc.stop(ctx.currentTime + idx * 0.18 + 0.36);
      });
    } catch {
      // Silenzioso se il browser blocca l'audio automatico
    }
  }

  static formatSeconds(seconds) {
    const safe = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) {
      return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  getSnapshot() {
    const active = this.blockId !== null;
    const elapsed = Math.max(0, this.totalSeconds - this.remainingSeconds);
    const progressPercent =
      this.totalSeconds === 0 ? 0 : Math.min(100, Math.round((elapsed / this.totalSeconds) * 100));

    return {
      active,
      isRunning: this.isRunning,
      isPaused: this.isPaused,
      blockId: this.blockId,
      blockTitle: this.blockTitle,
      totalSeconds: this.totalSeconds,
      remainingSeconds: this.remainingSeconds,
      progressPercent,
      formattedRemaining: FocusTimer.formatSeconds(this.remainingSeconds),
    };
  }

  emitTick() {
    this.onTick(this.getSnapshot());
  }
}
