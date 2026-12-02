'use client';
import { create } from 'zustand';
import type { AdKind, LocationPoint } from './api';

/** The create form floats over the main page; while picking a point it hides and the main map takes over. */
interface CreateState {
  open: boolean;
  /** Kind preselected by a link (?create=need). */
  preset: AdKind | null;
  picking: boolean;
  /** The point confirmed on the main map, handed back to the form. */
  picked: LocationPoint | null;
  /** What the point being picked is for, shown over the map. */
  pickHint: string;
  start: (preset?: AdKind | null) => void;
  close: () => void;
  pick: (hint?: string) => void;
  finishPick: (point: LocationPoint | null) => void;
}

export const useCreate = create<CreateState>(set => ({
  open: false, preset: null, picking: false, picked: null, pickHint: '',
  start: (preset = null) => set({ open: true, preset, picking: false, picked: null }),
  close: () => set({ open: false, picking: false }),
  pick: (hint = '') => set({ picking: true, picked: null, pickHint: hint }),
  finishPick: point => set({ picking: false, picked: point }),
}));
