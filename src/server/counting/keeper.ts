import { addCounts, cleanCounts, emptyCounts, type Counts } from "./counts.ts";

export type CountKey = "counts" | "counts-previous";
export interface CountStore {
  read(key: CountKey): Promise<{ data: unknown; etag: string | null }>; // data null when missing
  /** etag: string = only if unchanged; null = only if missing; undefined = always. Returns false when the condition failed. */
  write(key: CountKey, data: Counts, etag?: string | null): Promise<boolean>;
}
export type CountingTarget = "live" | "test" | "off";

export const SAVE_TRIES = 3;

/** Holds the counts not saved yet and saves them safely. Log lines are events only, never a word. */
export class CountKeeper {
  readonly target: CountingTarget;
  private store: CountStore | null;
  private log: (event: string) => void;
  private unsaved = emptyCounts();
  private running: Promise<unknown> = Promise.resolve();

  constructor(opts: { store: CountStore | null; target: CountingTarget; log: (event: string) => void }) {
    this.store = opts.store;
    this.target = opts.target;
    this.log = opts.log;
  }

  addGame(delta: Counts): void {
    addCounts(this.unsaved, delta);
  }

  /** One save at a time; a call during a save waits for it. Never rejects. */
  save(): Promise<void> {
    return this.queue(() => this.saveNow()).catch(() => {});
  }

  /** Stored counts plus the unsaved ones. Rejects if the store can't be read. */
  async current(): Promise<Counts> {
    const out = emptyCounts();
    if (this.store) {
      const { data } = await this.store.read("counts");
      const stored = data === null || data === undefined ? emptyCounts() : cleanCounts(data);
      if (!stored) throw new Error("stored counts are not valid");
      addCounts(out, stored);
    }
    addCounts(out, this.unsaved);
    return out;
  }

  /** Copies the stored counts to "counts-previous", then empties "counts" and the unsaved total. */
  reset(): Promise<void> {
    return this.queue(async () => {
      if (this.store) {
        const { data } = await this.store.read("counts");
        // Keep the backup: copy raw data we can't read (to recover it) or real counts, never an empty total.
        if (data !== null && data !== undefined) {
          const valid = cleanCounts(data);
          if (!valid || !isEmpty(valid)) await this.store.write("counts-previous", data as Counts);
        }
        await this.store.write("counts", emptyCounts());
      }
      this.unsaved = emptyCounts();
    });
  }

  private queue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.running.then(task, task);
    this.running = next.catch(() => {});
    return next;
  }

  private async saveNow(): Promise<void> {
    const store = this.store;
    if (!store) return;
    const taken = this.unsaved;
    if (isEmpty(taken)) return;
    this.unsaved = emptyCounts();
    const putBack = () => addCounts(this.unsaved, taken);
    try {
      for (let tries = 1; tries <= SAVE_TRIES; tries++) {
        const { data, etag } = await store.read("counts");
        const base = data === null || data === undefined ? emptyCounts() : cleanCounts(data);
        if (!base) { putBack(); this.log("counts-invalid"); return; }
        addCounts(base, taken);
        if (await store.write("counts", base, etag)) { this.log("counts-saved"); return; }
        this.log("counts-conflict");
      }
      putBack();
      this.log("counts-save-failed");
    } catch {
      putBack();
      this.log("counts-save-failed");
    }
  }
}

/** True when nothing was counted: a fresh empty total has no groups, words or numbers. */
function isEmpty(c: Counts): boolean {
  return JSON.stringify(c) === JSON.stringify(emptyCounts());
}
