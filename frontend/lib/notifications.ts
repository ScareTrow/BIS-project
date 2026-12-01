'use client';
import { create } from 'zustand';
import type { Notification } from './api';

interface NotificationState {
  items: Notification[];
  unread: number;
  loaded: boolean;
  /** Set by the poller; reloads now. */
  reload: () => Promise<void>;
  set: (state: Partial<Pick<NotificationState, 'items' | 'unread' | 'loaded'>>) => void;
  setReload: (reload: () => Promise<void>) => void;
}

export const useNotifications = create<NotificationState>(set => ({
  items: [], unread: 0, loaded: false,
  reload: async () => {},
  set: state => set(state),
  setReload: reload => set({ reload }),
}));
