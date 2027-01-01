import { useSyncExternalStore } from 'react';
import {
  getExportProgress,
  subscribeExportProgress,
  type ExportProgress
} from '../utils/exportProgressStore';

/** Reads the export progress. Only the components that show it re-render. */
export function useExportProgress(): ExportProgress | null {
  return useSyncExternalStore(subscribeExportProgress, getExportProgress, getExportProgress);
}
