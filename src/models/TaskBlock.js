/**
 * TaskBlock.js
 * -----------------------------------------------------------------------------
 * Rappresenta un SINGOLO blocco orario nella timeline giornaliera.
 *
 * Principio OOP applicato: INCAPSULAMENTO e RESPONSABILITÀ SINGOLA.
 * Questa classe sa tutto ciò che riguarda un singolo blocco (titolo, orari,
 * durata, stato, validazione, sovrapposizione con un altro blocco), ma NON sa
 * nulla di HTML, CSS o database Supabase.
 */

// Object.freeze impedisce di modificare per sbaglio questi valori altrove nel codice.
export const TASK_STATUSES = Object.freeze({
  TODO: 'todo',               // Da fare
  IN_PROGRESS: 'in_progress', // In corso
  DONE: 'done',               // Completato
  SKIPPED: 'skipped',         // Saltato
});

// Ordine con cui cambia lo stato quando facciamo tap rapido su iPhone
export const STATUS_FLOW = Object.freeze([
  TASK_STATUSES.TODO,
  TASK_STATUSES.IN_PROGRESS,
  TASK_STATUSES.DONE,
  TASK_STATUSES.SKIPPED,
]);

export const TASK_CATEGORIES = Object.freeze({
  FOCUS: 'focus',       // Deep work / studio / coding
  WORK: 'work',         // Riunioni / lavoro operativo
  HEALTH: 'health',     // Allenamento / pasti / riposo
  PERSONAL: 'personal', // Vita privata / commissioni
  ADMIN: 'admin',       // Email / burocrazia
});

export class TaskBlock {
  /**
   * Il constructor viene eseguito ogni volta che scriviamo `new TaskBlock({...})`.
   * Usiamo un oggetto come parametro (destrutturazione) così l'ordine dei campi
   * non conta e possiamo dare valori di default chiari.
   */
  constructor({
    id = null,
    title,
    startTime,
    endTime,
    category = TASK_CATEGORIES.FOCUS,
    status = TASK_STATUSES.TODO,
    isPriority = false,
    notes = '',
  }) {
    // Se non viene passato un id (es. blocco nuovo), generiamo un UUID standard:
    // è lo stesso formato che usa PostgreSQL/Supabase, così saranno già compatibili!
    this.id = id ?? TaskBlock.generateId();
    this.title = typeof title === 'string' ? title.trim() : '';
    this.startTime = startTime; // formato atteso: "HH:MM", es. "09:00"
    this.endTime = endTime;     // formato atteso: "HH:MM", es. "10:30"
    this.category = category;
    this.status = status;
    this.isPriority = Boolean(isPriority);
    this.notes = typeof notes === 'string' ? notes.trim() : '';

    // Validiamo subito i dati: in OOP un oggetto non dovrebbe mai nascere "rotto".
    this.validate();
  }

  /**
   * Genera un identificatore univoco.
   * Usa crypto.randomUUID() (nativo nei browser moderni e HTTPS).
   */
  static generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    // Fallback semplice nel caso rarissimo di ambienti non sicuri
    return `blk_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Metodo statico di utilità: trasforma "09:30" in 570 (minuti dalla mezzanotte).
   * Perché è `static`? Perché non dipende da un singolo blocco: è una pura
   * funzione di conversione legata al concetto di orario di TaskBlock.
   */
  static timeToMinutes(timeStr) {
    if (typeof timeStr !== 'string') return NaN;

    // Regex che accetta solo orari validi da 00:00 a 23:59
    const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
    const match = timeStr.match(timePattern);
    if (!match) return NaN;

    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    return hours * 60 + minutes;
  }

  /**
   * Operazione inversa di timeToMinutes: trasforma 570 in "09:30".
   * Utile per spostare blocchi di ±15 min e cercare il primo slot libero.
   */
  static minutesToTime(totalMinutes) {
    if (!Number.isFinite(totalMinutes) || totalMinutes < 0 || totalMinutes > 23 * 60 + 59) {
      throw new Error(`Minuti fuori intervallo valido (0-1439): ${totalMinutes}.`);
    }
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  /**
   * Controlla che tutte le regole di integrità del blocco siano rispettate.
   * Se trova un problema, lancia un errore esplicito invece di lasciare dati corrotti.
   */
  validate() {
    if (!this.title) {
      throw new Error('Il titolo del blocco non può essere vuoto.');
    }

    const start = TaskBlock.timeToMinutes(this.startTime);
    const end = TaskBlock.timeToMinutes(this.endTime);

    if (Number.isNaN(start) || Number.isNaN(end)) {
      throw new Error(
        `Orari non validi ("${this.startTime}" - "${this.endTime}"). Usa il formato HH:MM, es. "09:00".`
      );
    }

    if (end <= start) {
      throw new Error(
        `L'orario di fine (${this.endTime}) deve essere successivo all'inizio (${this.startTime}).`
      );
    }

    const validStatuses = Object.values(TASK_STATUSES);
    if (!validStatuses.includes(this.status)) {
      throw new Error(`Stato "${this.status}" non valido. Stati consentiti: ${validStatuses.join(', ')}.`);
    }

    const validCategories = Object.values(TASK_CATEGORIES);
    if (!validCategories.includes(this.category)) {
      throw new Error(
        `Categoria "${this.category}" non valida. Categorie consentite: ${validCategories.join(', ')}.`
      );
    }
  }

  // --- GETTER (proprietà calcolate) ------------------------------------------
  // Un `get` si legge come una normale proprietà (es. `block.durationMinutes`),
  // ma calcola sempre il valore aggiornato al volo.

  get startMinutes() {
    return TaskBlock.timeToMinutes(this.startTime);
  }

  get endMinutes() {
    return TaskBlock.timeToMinutes(this.endTime);
  }

  get durationMinutes() {
    return this.endMinutes - this.startMinutes;
  }

  /** Trasforma i minuti in etichetta leggibile: 120 -> "2h", 90 -> "1h 30m", 45 -> "45m". */
  get formattedDuration() {
    const hours = Math.floor(this.durationMinutes / 60);
    const mins = this.durationMinutes % 60;
    if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
    if (hours > 0) return `${hours}h`;
    return `${mins}m`;
  }

  /** Un blocco è "attivo" se è ancora da completare (da fare o in corso). */
  get isActive() {
    return this.status === TASK_STATUSES.TODO || this.status === TASK_STATUSES.IN_PROGRESS;
  }

  get isDone() {
    return this.status === TASK_STATUSES.DONE;
  }

  get isSkipped() {
    return this.status === TASK_STATUSES.SKIPPED;
  }

  // --- METODI DI COMPORTAMENTO -----------------------------------------------

  /** Imposta uno stato specifico dopo aver verificato che sia valido. */
  setStatus(newStatus) {
    const validStatuses = Object.values(TASK_STATUSES);
    if (!validStatuses.includes(newStatus)) {
      throw new Error(`Stato "${newStatus}" non valido.`);
    }
    this.status = newStatus;
    return this;
  }

  /**
   * Toggle classico: se è completato torna "da fare", altrimenti diventa "completato".
   * Utile per la spunta rapida su una checkbox.
   */
  toggleDone() {
    this.status = this.isDone ? TASK_STATUSES.TODO : TASK_STATUSES.DONE;
    return this.status;
  }

  /**
   * Fa ruotare lo stato in sequenza: todo -> in_progress -> done -> skipped -> todo.
   * Comodissimo da usare con un tap rapido su iPhone.
   */
  cycleStatus() {
    const currentIndex = STATUS_FLOW.indexOf(this.status);
    const nextIndex = (currentIndex + 1) % STATUS_FLOW.length;
    this.status = STATUS_FLOW[nextIndex];
    return this.status;
  }

  /**
   * Verifica se questo blocco si sovrappone temporalmente con `otherBlock`.
   *
   * Nota matematica: due intervalli [A_start, A_end) e [B_start, B_end) si
   * sovrappongono se e solo se A inizia prima che B finisca E B inizia prima
   * che A finisca. Usando `<` stretto, 09:00-10:00 e 10:00-11:00 NON si toccano!
   */
  overlapsWith(otherBlock) {
    if (!(otherBlock instanceof TaskBlock)) {
      throw new Error('overlapsWith richiede un altro oggetto TaskBlock.');
    }
    return (
      this.startMinutes < otherBlock.endMinutes &&
      otherBlock.startMinutes < this.endMinutes
    );
  }

  /**
   * Restituisce un NUOVO TaskBlock spostato di `deltaMinutes` (es. -15 o +15),
   * mantenendo inalterata la durata e rispettando la fascia timeline 05:00-23:00.
   */
  shiftedBy(deltaMinutes, { minMinutes = 5 * 60, maxMinutes = 23 * 60 } = {}) {
    const newStart = this.startMinutes + deltaMinutes;
    const newEnd = this.endMinutes + deltaMinutes;

    if (newStart < minMinutes || newEnd > maxMinutes) {
      throw new Error('Impossibile spostare il blocco fuori dalla timeline (05:00 – 23:00).');
    }

    return new TaskBlock({
      ...this.toJSON(),
      startTime: TaskBlock.minutesToTime(newStart),
      endTime: TaskBlock.minutesToTime(newEnd),
    });
  }

  /**
   * Restituisce un NUOVO TaskBlock con durata modificata di `deltaMinutes` (es. +15 / -15).
   * Durata minima: 15 minuti; limite massimo fine: 23:00.
   */
  resizedBy(deltaMinutes, { minDuration = 15, maxMinutes = 23 * 60 } = {}) {
    const newEnd = this.endMinutes + deltaMinutes;
    if (newEnd - this.startMinutes < minDuration) {
      throw new Error(`La durata minima di un blocco è ${minDuration} minuti.`);
    }
    if (newEnd > maxMinutes) {
      throw new Error("Il blocco non può superare le 23:00.");
    }

    return new TaskBlock({
      ...this.toJSON(),
      endTime: TaskBlock.minutesToTime(newEnd),
    });
  }

  /**
   * Trasforma questa istanza in un oggetto JavaScript semplice (plain object).
   * Ci servirà nello Step 3 per inviare i dati a Supabase o salvarli come JSON.
   */
  toJSON() {
    return {
      id: this.id,
      title: this.title,
      startTime: this.startTime,
      endTime: this.endTime,
      category: this.category,
      status: this.status,
      isPriority: this.isPriority,
      notes: this.notes,
    };
  }

  /**
   * Metodo Factory: dato un oggetto grezzo (es. arrivato dal database),
   * ricostruisce una vera istanza di TaskBlock con tutti i suoi metodi.
   */
  static fromJSON(rawData) {
    return new TaskBlock(rawData);
  }
}
