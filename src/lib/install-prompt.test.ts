import assert from "node:assert/strict";
import { test } from "node:test";

import {
  captureInstallPrompt,
  dismissInstallBanner,
  getInstallSnapshot,
  getServerInstallSnapshot,
} from "./install-prompt.ts";

test("dismissal remains safe when browser storage is unavailable", () => {
  const previousWindow = (globalThis as typeof globalThis & { window?: Window }).window;
  const blockedStorage = {
    getItem: () => { throw new DOMException("Storage is blocked", "SecurityError"); },
    setItem: () => { throw new DOMException("Storage is blocked", "SecurityError"); },
    removeItem: () => { throw new DOMException("Storage is blocked", "SecurityError"); },
    clear: () => undefined,
    key: () => null,
    length: 0,
  } as Storage;

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: blockedStorage,
      matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
      navigator: {},
      addEventListener: () => undefined,
    },
  });

  try {
    assert.doesNotThrow(() => dismissInstallBanner());
    assert.equal(getInstallSnapshot().showBanner, false);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, "window", { configurable: true, value: previousWindow });
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});

test("appinstalled handling remains safe when localStorage.removeItem throws", () => {
  const previousWindow = (globalThis as typeof globalThis & { window?: Window }).window;
  const listeners = new Map<string, EventListener>();
  const blockedStorage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => { throw new DOMException("Storage is blocked", "SecurityError"); },
    clear: () => undefined,
    key: () => null,
    length: 0,
  } as Storage;

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: blockedStorage,
      matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
      navigator: {},
      addEventListener: (type: string, listener: EventListener) => listeners.set(type, listener),
    },
  });

  try {
    captureInstallPrompt();
    const installedListener = listeners.get("appinstalled");
    assert.ok(installedListener);
    assert.doesNotThrow(() => installedListener(new Event("appinstalled")));
    assert.equal(getInstallSnapshot().installed, true);
    assert.equal(getInstallSnapshot().showBanner, false);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, "window", { configurable: true, value: previousWindow });
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});


test("server install snapshot is stable and hides the browser-only prompt", () => {
  const first = getServerInstallSnapshot();
  const second = getServerInstallSnapshot();
  assert.equal(first, second);
  assert.equal(first.event, null);
  assert.equal(first.installed, false);
  assert.equal(first.showBanner, false);
});
