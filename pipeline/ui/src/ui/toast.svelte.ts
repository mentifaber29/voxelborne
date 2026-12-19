/* What an action came to (ui1): a short line in the corner that goes by itself,
 * for the answer to something the person just did ("Server 3 is starting").
 * An error stays longer and can be closed. What must not be missed is not a
 * toast: that belongs on the page, where it stays.
 */
export type ToastKind = "info" | "ok" | "warn" | "error";

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

/** At most this many at once: the oldest goes when another comes. */
const KEPT = 4;

class Toasts {
  list = $state.raw<Toast[]>([]);
  private next = 1;

  /** Shows a line; `ms` 0 keeps it until it is closed. */
  show(text: string, kind: ToastKind = "info", ms: number = kind === "error" ? 9000 : 5000): number {
    const id = this.next++;
    this.list = [...this.list, { id, text, kind }].slice(-KEPT);
    if (ms > 0) setTimeout(() => this.dismiss(id), ms);
    return id;
  }

  dismiss(id: number): void {
    this.list = this.list.filter((toast) => toast.id !== id);
  }
}

export const toasts = new Toasts();

export const toast = (text: string, kind: ToastKind = "info", ms?: number): number => toasts.show(text, kind, ms);
