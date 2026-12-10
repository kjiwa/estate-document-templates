import { signal } from "@preact/signals";

// Set only on a successful save (never on cancel, never persisted across
// reloads) — the Data card's "Last saved" line.
export const lastSavedAt = signal<Date | null>(null);

// The last save or open that failed for a reason other than a user cancel.
export const fileError = signal<string | null>(null);

const SAVE_ERROR = "The file couldn't be saved. Try again.";
const OPEN_ERROR = "The file couldn't be opened. Try again.";

const REVOKE_DELAY_MS = 1000;

// Lowercase `[a-z0-9-]` filename stem for a user-entered name.
export function fileSlug(name: string, fallback: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

function extensionFor(mimeType: string): string {
  if (mimeType === "application/json") return "json";
  if (mimeType === "text/html") return "html";
  return "txt";
}

function saveViaAnchor(
  suggestedName: string,
  mimeType: string,
  contents: string
): void {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = suggestedName;
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

// Uses the File System Access API's save picker when present; falls back to
// a `Blob` + object-URL anchor click (Firefox, Safari, and headless
// Playwright, none of which implement the picker). Returns `false` on a
// failure or a user cancel (`AbortError`) so the "Last saved" indicator is
// not updated — the anchor fallback has no cancel signal of its own, so it
// always resolves `true`.
export async function saveFile(
  suggestedName: string,
  mimeType: string,
  contents: string
): Promise<boolean> {
  fileError.value = null;
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description: extensionFor(mimeType).toUpperCase(),
            accept: { [mimeType]: [`.${extensionFor(mimeType)}`] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(contents);
      await writable.close();
      lastSavedAt.value = new Date();
      return true;
    } catch (error) {
      if (!isCancel(error)) fileError.value = SAVE_ERROR;
      return false;
    }
  }

  saveViaAnchor(suggestedName, mimeType, contents);
  lastSavedAt.value = new Date();
  return true;
}

function isCancel(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export interface OpenedFile {
  name: string;
  contents: string;
}

async function readOpened(file: File): Promise<OpenedFile> {
  return { name: file.name, contents: await file.text() };
}

function openViaInput(accept: string): Promise<OpenedFile | null> {
  return new Promise((resolve) => {
    const input = window.document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.style.display = "none";
    input.addEventListener("cancel", () => {
      input.remove();
      resolve(null);
    });
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) {
        resolve(null);
        return;
      }
      readOpened(file)
        .then(resolve)
        .catch(() => {
          fileError.value = OPEN_ERROR;
          resolve(null);
        });
    });
    window.document.body.appendChild(input);
    input.click();
  });
}

// Uses the File System Access API's open picker when present; falls back to
// a hidden `<input type="file">` otherwise. Resolves `null` on a cancel or a
// failure in either branch.
export async function openFile(accept: string): Promise<OpenedFile | null> {
  fileError.value = null;
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ accept: { "*/*": [accept] } }],
      });
      if (!handle) return null;
      const file = await handle.getFile();
      return await readOpened(file);
    } catch (error) {
      if (!isCancel(error)) fileError.value = OPEN_ERROR;
      return null;
    }
  }

  return openViaInput(accept);
}
