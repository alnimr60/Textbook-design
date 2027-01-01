/**
 * Export progress lives outside React state, so each page update does not
 * re-render the whole editor (preview and staging pages) during an export.
 */
export interface ExportProgress {
  current: number;
  total: number;
  message?: string;
}

let current: ExportProgress | null = null;
const listeners = new Set<() => void>();

export function setExportProgress(next: ExportProgress | null): void {
  current = next;
  for (const listener of listeners) listener();
}

export function getExportProgress(): ExportProgress | null {
  return current;
}

export function subscribeExportProgress(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
