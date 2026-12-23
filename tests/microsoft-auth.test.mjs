import assert from "node:assert/strict";
import test from "node:test";
import {
  isPopupBlockedError,
  isUserCancelledError,
  mapMicrosoftAuthError,
  resolveMicrosoftRedirectUri,
  watchPopupClosed,
} from "../src/utils/microsoft-auth.ts";

test("resolveMicrosoftRedirectUri uses explicit URI or falls back to origin + /login", () => {
  assert.equal(
    resolveMicrosoftRedirectUri("https://library.ptit.edu.vn/login", "http://localhost:8443"),
    "https://library.ptit.edu.vn/login",
  );
  assert.equal(
    resolveMicrosoftRedirectUri("", "http://localhost:8443/"),
    "http://localhost:8443/login",
  );
  assert.equal(resolveMicrosoftRedirectUri("   ", ""), "/login");
});

test("detects popup blocked and user cancellation errors", () => {
  assert.equal(isPopupBlockedError({ errorCode: "popup_window_error" }), true);
  assert.equal(isPopupBlockedError({ errorCode: "empty_window_error" }), true);
  assert.equal(isPopupBlockedError({ errorCode: "user_cancelled" }), false);

  assert.equal(isUserCancelledError({ errorCode: "user_cancelled" }), true);
  assert.equal(isUserCancelledError({ errorCode: "interaction_in_progress_cancelled" }), true);
  assert.equal(isUserCancelledError({ message: "network_error" }), false);
});

test("maps MSAL and Entra ID errors to clear Vietnamese messages", () => {
  const cancelled = mapMicrosoftAuthError({ errorCode: "user_cancelled" });
  assert.equal(cancelled.tone, "info");
  assert.match(cancelled.text, /hủy/i);

  const superseded = mapMicrosoftAuthError({ errorCode: "interaction_in_progress_cancelled" });
  assert.equal(superseded.tone, "info");
  assert.match(superseded.text, /hủy/i);

  const inProgress = mapMicrosoftAuthError({ errorCode: "interaction_in_progress" });
  assert.equal(inProgress.tone, "info");
  assert.match(inProgress.text, /đang mở/i);

  const adminApproval = mapMicrosoftAuthError({
    errorMessage: "AADSTS90094: This operation can only be performed by an administrator.",
  });
  assert.equal(adminApproval.tone, "error");
  assert.match(adminApproval.text, /AADSTS90094/);

  const unknown = mapMicrosoftAuthError(new Error("unexpected"));
  assert.equal(unknown.tone, "error");
  assert.match(unknown.text, /Không thể đăng nhập bằng tài khoản Microsoft/);
});

test("watchPopupClosed fires only after popup closes while main window has focus and grace elapses", () => {
  const popup = { closed: false };
  let focused = false;
  let focusListener = null;
  let pollCallback = null;
  let timeoutCallback = null;
  let closedCalls = 0;

  const dispose = watchPopupClosed(
    popup,
    {
      hasFocus: () => focused,
      addFocusListener: (listener) => {
        focusListener = listener;
        return () => {
          focusListener = null;
        };
      },
    },
    () => {
      closedCalls += 1;
    },
    {
      pollIntervalMs: 250,
      graceDelayMs: 700,
      setIntervalFn: (cb) => {
        pollCallback = cb;
        return 1;
      },
      clearIntervalFn: () => {
        pollCallback = null;
      },
      setTimeoutFn: (cb) => {
        timeoutCallback = cb;
        return 2;
      },
      clearTimeoutFn: () => {
        timeoutCallback = null;
      },
    },
  );

  // COOP case: popup reports closed while focus is still on Microsoft popup -> must NOT cancel
  popup.closed = true;
  pollCallback();
  assert.equal(timeoutCallback, null);
  assert.equal(closedCalls, 0);

  // User closes popup and main window regains focus -> starts grace timer
  focused = true;
  focusListener();
  assert.ok(timeoutCallback);
  assert.equal(closedCalls, 0);

  // Grace timer finishes without BroadcastChannel resolving -> triggers cancel
  timeoutCallback();
  assert.equal(closedCalls, 1);
  assert.equal(pollCallback, null);
  assert.equal(focusListener, null);

  dispose();
});

test("watchPopupClosed cancels grace timer if disposed when auth completes in time", () => {
  const popup = { closed: true };
  let timeoutCleared = false;
  let closedCalls = 0;
  let pollCallback = null;

  const dispose = watchPopupClosed(
    popup,
    {
      hasFocus: () => true,
      addFocusListener: () => () => {},
    },
    () => {
      closedCalls += 1;
    },
    {
      setIntervalFn: (cb) => {
        pollCallback = cb;
        return 1;
      },
      clearIntervalFn: () => {},
      setTimeoutFn: () => 2,
      clearTimeoutFn: () => {
        timeoutCleared = true;
      },
    },
  );

  pollCallback();
  dispose();
  assert.equal(timeoutCleared, true);
  assert.equal(closedCalls, 0);
});
