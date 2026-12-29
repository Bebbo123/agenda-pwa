/**
 * BarcodeScannerService.js
 * -----------------------------------------------------------------------------
 * Gestisce la scansione dei codici a barre tramite fotocamera (iPhone Safari
 * via HTTPS e Chrome Desktop).
 *
 * Strategia dual-engine compatibile con iOS:
 * 1. Se il browser supporta `BarcodeDetector` nativo, lo usa direttamente (0 KB).
 * 2. Su iPhone Safari (dove `BarcodeDetector` non è ancora nativo), carica al
 *    volo `@zxing/browser` via ES Module per leggere EAN-13, EAN-8 e UPC-A!
 *
 * Nota sicurezza: `stop()` rilascia sempre tutte le tracce video così il LED
 * verde della fotocamera sull'iPhone si spegne immediatamente.
 */

export class BarcodeScannerService {
  constructor() {
    this.stream = null;
    this.rafId = null;
    this.zxingControls = null;
    this.isActive = false;
  }

  /**
   * Avvia la fotocamera posteriore su `videoElement` e invoca `onDetected(code)`
   * appena viene letto un codice a barre valido.
   */
  async start(videoElement, onDetected) {
    this.stop();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Fotocamera non disponibile in questo browser. Inserisci il codice a barre manualmente qui sotto.'
      );
    }

    this.isActive = true;

    // Attributi obbligatori su iPhone Safari per mostrare il video inline nella pagina
    videoElement.setAttribute('playsinline', 'true');
    videoElement.playsInline = true;
    videoElement.muted = true;
    videoElement.autoplay = true;

    // 1. Percorso nativo (Chrome / Android / Edge)
    if ('BarcodeDetector' in window) {
      try {
        await this.startNativeDetector(videoElement, onDetected);
        return;
      } catch (err) {
        console.warn('[Scanner] BarcodeDetector nativo fallito, provo ZXing:', err);
      }
    }

    // 2. Percorso universale compatibile con iPhone Safari (@zxing/browser)
    await this.startZxingDetector(videoElement, onDetected);
  }

  async startNativeDetector(videoElement, onDetected) {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    if (!this.isActive) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.stream = stream;
    videoElement.srcObject = stream;
    await videoElement.play();

    const detector = new window.BarcodeDetector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
    });

    const scanFrame = async () => {
      if (!this.isActive) return;
      try {
        if (videoElement.readyState >= 2) {
          const barcodes = await detector.detect(videoElement);
          if (barcodes.length > 0 && barcodes[0].rawValue) {
            const code = barcodes[0].rawValue;
            this.stop();
            onDetected(code);
            return;
          }
        }
      } catch {
        // Ignora errori transitori del singolo fotogramma
      }
      this.rafId = requestAnimationFrame(scanFrame);
    };

    this.rafId = requestAnimationFrame(scanFrame);
  }

  async startZxingDetector(videoElement, onDetected) {
    const { BrowserMultiFormatReader } = await import('https://esm.sh/@zxing/browser@0.1.5');
    if (!this.isActive) return;

    const reader = new BrowserMultiFormatReader();
    const constraints = {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    };

    this.zxingControls = await reader.decodeFromConstraints(
      constraints,
      videoElement,
      (result) => {
        if (!this.isActive || !result) return;
        const code = result.getText();
        if (code) {
          this.stop();
          onDetected(code);
        }
      }
    );
  }

  /** Ferma immediatamente la fotocamera e ogni ciclo di scansione. */
  stop() {
    this.isActive = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.zxingControls) {
      try {
        this.zxingControls.stop();
      } catch {
        // Ignora se già fermato
      }
      this.zxingControls = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
  }
}
