export interface MicrosoftErrorLike {
  errorCode?: string;
  errorMessage?: string;
  subError?: string;
  message?: string;
}

export const DEFAULT_MICROSOFT_AUTHORITY = "https://login.microsoftonline.com/organizations";

export function resolveMicrosoftRedirectUri(configuredUri: string, origin?: string): string {
  const trimmed = configuredUri.trim();
  if (trimmed) return trimmed;
  const normalizedOrigin = (origin || "").trim().replace(/\/+$/, "");
  return normalizedOrigin ? `${normalizedOrigin}/login` : "/login";
}

function combinedErrorText(error: unknown): { code: string; detail: string } {
  if (!error || typeof error !== "object") {
    return { code: "", detail: typeof error === "string" ? error : "" };
  }
  const obj = error as MicrosoftErrorLike;
  const code = String(obj.errorCode || "").trim().toLowerCase();
  const detail = [obj.errorCode, obj.subError, obj.errorMessage, obj.message]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");
  return { code, detail };
}

export function isPopupBlockedError(error: unknown): boolean {
  const { code, detail } = combinedErrorText(error);
  return (
    code === "popup_window_error"
    || code === "empty_window_error"
    || /popup_window_error|empty_window_error|blocked.*popup/i.test(detail)
  );
}

export interface PopupWindowLike {
  readonly closed: boolean;
}

export interface FocusTargetLike {
  hasFocus(): boolean;
  addFocusListener(listener: () => void): () => void;
}

export interface PopupCloseWatcherOptions {
  pollIntervalMs?: number;
  graceDelayMs?: number;
  setIntervalFn?: (cb: () => void, ms: number) => ReturnType<typeof setInterval>;
  clearIntervalFn?: (id: ReturnType<typeof setInterval>) => void;
  setTimeoutFn?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

export function watchPopupClosed(
  popup: PopupWindowLike,
  focusTarget: FocusTargetLike,
  onClosed: () => void,
  options: PopupCloseWatcherOptions = {},
): () => void {
  const pollIntervalMs = options.pollIntervalMs ?? 250;
  const graceDelayMs = options.graceDelayMs ?? 700;
  const setIntervalFn = options.setIntervalFn ?? ((cb, ms) => globalThis.setInterval(cb, ms));
  const clearIntervalFn = options.clearIntervalFn ?? ((id) => globalThis.clearInterval(id));
  const setTimeoutFn = options.setTimeoutFn ?? ((cb, ms) => globalThis.setTimeout(cb, ms));
  const clearTimeoutFn = options.clearTimeoutFn ?? ((id) => globalThis.clearTimeout(id));

  let disposed = false;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;

  const clearGraceTimer = () => {
    if (graceTimer !== null) {
      clearTimeoutFn(graceTimer);
      graceTimer = null;
    }
  };

  let intervalId: ReturnType<typeof setInterval> | null = null;
  let removeFocusListener: (() => void) | null = null;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearGraceTimer();
    if (intervalId !== null) {
      clearIntervalFn(intervalId);
      intervalId = null;
    }
    if (removeFocusListener) {
      removeFocusListener();
      removeFocusListener = null;
    }
  };

  const checkClosed = () => {
    if (disposed) return;
    let isClosed = false;
    try {
      isClosed = Boolean(popup.closed);
    } catch {
      isClosed = false;
    }
    if (isClosed && focusTarget.hasFocus()) {
      if (graceTimer === null) {
        graceTimer = setTimeoutFn(() => {
          if (disposed) return;
          dispose();
          onClosed();
        }, graceDelayMs);
      }
      return;
    }
    clearGraceTimer();
  };

  intervalId = setIntervalFn(checkClosed, pollIntervalMs);
  removeFocusListener = focusTarget.addFocusListener(checkClosed);

  return dispose;
}

export function isUserCancelledError(error: unknown): boolean {
  const { code, detail } = combinedErrorText(error);
  return (
    code === "user_cancelled"
    || code === "interaction_in_progress_cancelled"
    || /user_cancelled|interaction_in_progress_cancelled|access_denied.*cancel/i.test(detail)
  );
}

export function mapMicrosoftAuthError(error: unknown): { tone: "info" | "error"; text: string } {
  const { code, detail } = combinedErrorText(error);

  if (isUserCancelledError(error)) {
    return { tone: "info", text: "Bạn đã hủy quá trình đăng nhập bằng tài khoản Microsoft." };
  }
  if (code === "interaction_in_progress" || /interaction_in_progress/i.test(detail)) {
    return {
      tone: "info",
      text: "Cửa sổ đăng nhập Microsoft đang mở. Vui lòng hoàn tất hoặc đóng cửa sổ đó rồi thử lại.",
    };
  }
  if (/AADSTS90094|AADSTS65001|consent_required|admin\s*approval/i.test(detail)) {
    return {
      tone: "error",
      text: "Tài khoản tổ chức đang yêu cầu quản trị viên Học viện phê duyệt ứng dụng (AADSTS90094). Vui lòng liên hệ quản trị viên hoặc dùng tài khoản thư viện.",
    };
  }
  if (/AADSTS50020|AADSTS500200/i.test(detail)) {
    return {
      tone: "error",
      text: "Tài khoản Microsoft này chưa được phép truy cập ứng dụng. Vui lòng dùng email do Học viện cấp.",
    };
  }
  if (/AADSTS9002325|AADSTS50011|redirect_uri/i.test(detail)) {
    return {
      tone: "error",
      text: "Cấu hình Redirect URI hoặc SPA PKCE trên Microsoft Entra ID chưa khớp với địa chỉ hiện tại.",
    };
  }
  if (code === "monitor_window_timeout" || /timed?\s*out/i.test(detail)) {
    return {
      tone: "error",
      text: "Quá thời gian chờ xác thực Microsoft. Vui lòng thử lại.",
    };
  }
  return {
    tone: "error",
    text: "Không thể đăng nhập bằng tài khoản Microsoft. Vui lòng thử lại hoặc sử dụng tài khoản thư viện.",
  };
}
