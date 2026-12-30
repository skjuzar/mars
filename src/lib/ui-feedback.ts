export type ToastType = "success" | "error" | "info";

export interface ToastPayload {
  id: string;
  message: string;
  type: ToastType;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
}

interface ConfirmEventDetail extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

const TOAST_EVENT = "mars:toast";
const CONFIRM_EVENT = "mars:confirm";

export function showToast(message: string, type: ToastType = "success"): void {
  if (typeof window === "undefined") return;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  window.dispatchEvent(
    new CustomEvent<ToastPayload>(TOAST_EVENT, {
      detail: { id, message, type },
    })
  );
}

export function requestConfirm(options: ConfirmOptions): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    window.dispatchEvent(
      new CustomEvent<ConfirmEventDetail>(CONFIRM_EVENT, {
        detail: { ...options, resolve },
      })
    );
  });
}

export { TOAST_EVENT, CONFIRM_EVENT };
export type { ConfirmEventDetail };
