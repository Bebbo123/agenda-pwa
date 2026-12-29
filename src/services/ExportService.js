/**
 * ExportService.js
 * -----------------------------------------------------------------------------
 * Servizio OOP puro per il backup ed esportazione dei dati dell'agenda
 * in formato JSON (completo, per archivio) e CSV (compatibile con Excel / Sheets).
 */

export class ExportService {
  /**
   * Genera una stringa JSON strutturata con tutti i dati della settimana.
   */
  buildWeekJSON({ startDate, endDate, agendas, quickNotes, customTemplates, reviews, weeklyStats }) {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 'agenda-pwa-v2',
      week: { startDate, endDate },
      weeklyStats: weeklyStats ? weeklyStats.toJSON() : null,
      days: agendas.map((agenda) => ({
        date: agenda.date,
        stats: agenda.getStats(),
        blocks: agenda.blocks.map((b) => b.toJSON()),
      })),
      reviews: reviews.map((r) => r.toJSON()),
      quickNotes: quickNotes.map((n) => n.toJSON()),
      customTemplates: customTemplates.map((t) => t.toJSON()),
    };
    return JSON.stringify(payload, null, 2);
  }

  /**
   * Genera una stringa CSV (RFC-4180) di tutti i blocchi della settimana.
   * Include il BOM UTF-8 (\uFEFF) così Excel apre correttamente gli accenti italiani!
   */
  buildWeekCSV({ agendas }) {
    const headers = [
      'Data',
      'Inizio',
      'Fine',
      'Durata (min)',
      'Titolo',
      'Categoria',
      'Stato',
      'Priorita',
      'Note',
    ];

    const rows = [headers.join(',')];

    for (const agenda of agendas) {
      for (const block of agenda.blocks) {
        const cols = [
          agenda.date,
          block.startTime,
          block.endTime,
          String(block.durationMinutes),
          block.title,
          block.category,
          block.status,
          block.isPriority ? 'Si' : 'No',
          block.notes,
        ].map((val) => this.escapeCsvCell(val));

        rows.push(cols.join(','));
      }
    }

    return `\uFEFF${rows.join('\n')}`;
  }

  escapeCsvCell(value) {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  }

  /** Avvia il download locale di un file nel browser (iOS Safari e Desktop). */
  downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  exportWeekAsJSON(data) {
    const json = this.buildWeekJSON(data);
    this.downloadFile(
      `agenda-backup-${data.startDate}_${data.endDate}.json`,
      json,
      'application/json;charset=utf-8'
    );
  }

  exportWeekAsCSV(data) {
    const csv = this.buildWeekCSV(data);
    this.downloadFile(
      `agenda-settimana-${data.startDate}_${data.endDate}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  }
}
