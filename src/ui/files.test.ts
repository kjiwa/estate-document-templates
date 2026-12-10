import { parseHTML } from "linkedom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fileError, fileSlug, lastSavedAt, openFile, saveFile } from "./files";

// `saveFile`/`openFile` read the module-global `window`, which does not
// exist in Vitest's `node` environment — stubbed per test via
// `vi.stubGlobal`, restored afterward. The real File System Access picker
// cannot run in headless Chromium either, so both the feature-detected and
// fallback branches are exercised here with stand-ins.
function stubDom() {
  const { window } = parseHTML("<!doctype html><html><body></body></html>");
  // linkedom's `window` shares mutable state across `parseHTML` calls (a
  // property set on one instance is visible on the next) — explicitly
  // clearing the pickers keeps each test's feature-detection independent
  // of whichever earlier test last stubbed one.
  (window as unknown as Record<string, unknown>).showSaveFilePicker = undefined;
  (window as unknown as Record<string, unknown>).showOpenFilePicker = undefined;
  vi.stubGlobal("window", window);
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:stub"),
    revokeObjectURL: vi.fn(),
  });
  return window;
}

beforeEach(() => {
  lastSavedAt.value = null;
  fileError.value = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("saveFile", () => {
  it("falls back to a Blob + anchor click when no picker is present", async () => {
    const window = stubDom();
    let clicked = false;
    const originalCreateElement = window.document.createElement.bind(
      window.document
    );
    window.document.createElement = ((tag: string) => {
      const el = originalCreateElement(tag);
      if (tag === "a") {
        el.click = () => {
          clicked = true;
        };
      }
      return el;
    }) as typeof window.document.createElement;

    const result = await saveFile("plan.json", "application/json", "{}");

    expect(result).toBe(true);
    expect(clicked).toBe(true);
    expect(lastSavedAt.value).not.toBeNull();
  });

  it("writes through showSaveFilePicker when present and sets lastSavedAt", async () => {
    const window = stubDom();
    let written = "";
    (window as unknown as Record<string, unknown>).showSaveFilePicker = vi.fn(
      async () => ({
        createWritable: async () => ({
          write: async (data: string) => {
            written = data;
          },
          close: async () => {},
        }),
      })
    );

    const result = await saveFile("plan.json", "application/json", "{}");

    expect(result).toBe(true);
    expect(written).toBe("{}");
    expect(lastSavedAt.value).not.toBeNull();
  });

  it("returns false and leaves lastSavedAt unset on a picker cancel", async () => {
    const window = stubDom();
    const abortError = Object.assign(new Error("cancelled"), {
      name: "AbortError",
    });
    (window as unknown as Record<string, unknown>).showSaveFilePicker = vi.fn(
      async () => {
        throw abortError;
      }
    );

    const result = await saveFile("plan.json", "application/json", "{}");

    expect(result).toBe(false);
    expect(lastSavedAt.value).toBeNull();
  });
});

describe("openFile", () => {
  it("reads through showOpenFilePicker when present", async () => {
    const window = stubDom();
    (window as unknown as Record<string, unknown>).showOpenFilePicker = vi.fn(
      async () => [
        {
          getFile: async () => ({
            name: "a.json",
            text: async () => "file contents",
          }),
        },
      ]
    );

    const result = await openFile(".json");
    expect(result).toEqual({ name: "a.json", contents: "file contents" });
  });

  it("resolves null on a picker cancel", async () => {
    const window = stubDom();
    const abortError = Object.assign(new Error("cancelled"), {
      name: "AbortError",
    });
    (window as unknown as Record<string, unknown>).showOpenFilePicker = vi.fn(
      async () => {
        throw abortError;
      }
    );

    const result = await openFile(".json");
    expect(result).toBeNull();
  });

  it("falls back to a hidden file input when no picker is present", async () => {
    const window = stubDom();
    const originalCreateElement = window.document.createElement.bind(
      window.document
    );
    window.document.createElement = ((tag: string) => {
      const el = originalCreateElement(tag);
      if (tag === "input") {
        Object.defineProperty(el, "files", {
          value: [{ name: "b.json", text: async () => "fallback contents" }],
        });
        queueMicrotask(() => el.dispatchEvent(new window.Event("change")));
      }
      return el;
    }) as typeof window.document.createElement;

    const result = await openFile(".json");
    expect(result).toEqual({ name: "b.json", contents: "fallback contents" });
  });
});

describe("file failures", () => {
  const denied = async () => {
    throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
  };

  it("reports a failed save and leaves lastSavedAt unset", async () => {
    const window = stubDom();
    (window as unknown as Record<string, unknown>).showSaveFilePicker = denied;

    await expect(saveFile("plan.json", "application/json", "{}")).resolves.toBe(
      false
    );
    expect(fileError.value).toMatch(/couldn't be saved/);
    expect(lastSavedAt.value).toBeNull();
  });

  it("reports a failed open", async () => {
    const window = stubDom();
    (window as unknown as Record<string, unknown>).showOpenFilePicker = denied;

    await expect(openFile(".json")).resolves.toBeNull();
    expect(fileError.value).toMatch(/couldn't be opened/);
  });

  it("reports an unreadable file chosen through the fallback input", async () => {
    const window = stubDom();
    const originalCreateElement = window.document.createElement.bind(
      window.document
    );
    window.document.createElement = ((tag: string) => {
      const el = originalCreateElement(tag);
      if (tag === "input") {
        Object.defineProperty(el, "files", {
          value: [{ name: "c.json", text: denied }],
        });
        queueMicrotask(() => el.dispatchEvent(new window.Event("change")));
      }
      return el;
    }) as typeof window.document.createElement;

    await expect(openFile(".json")).resolves.toBeNull();
    expect(fileError.value).toMatch(/couldn't be opened/);
  });

  it("clears the last failure on the next attempt", async () => {
    const window = stubDom();
    fileError.value = "old";
    (window as unknown as Record<string, unknown>).showOpenFilePicker =
      async () => [];

    await openFile(".json");
    expect(fileError.value).toBeNull();
  });
});

describe("fileSlug", () => {
  it("lowercases and reduces to [a-z0-9-]", () => {
    expect(fileSlug("Jordan  Q. O'Neil/../x", "plan")).toBe(
      "jordan-q-o-neil-x"
    );
  });

  it("falls back when nothing survives", () => {
    expect(fileSlug("", "plan")).toBe("plan");
    expect(fileSlug("///", "plan")).toBe("plan");
  });
});
