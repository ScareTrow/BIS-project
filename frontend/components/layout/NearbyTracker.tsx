'use client';

import { useGeo } from '@/lib/geo';
import { useNearby } from '@/lib/nearby';
import { useStore } from '@/lib/store';
import { useEffect, useState } from 'react';

/**
 * Follows the device position for distances and the radius filter, only for signed-in users
 * and only after the browser permission is granted. Never prompts by itself: the prompt comes from
 * the «геолокацию» link in the filters.
 */
export default function NearbyTracker() {
  const signedIn = Boolean(useStore(state => state.user?.is_authenticated));
  const { set, requested } = useNearby();
  const shared = useGeo(state => state.position);
  const [watching, setWatching] = useState(false);

  useEffect(() => {
    if (!signedIn) { setWatching(false); set({ position: null, permission: 'unknown' }); return; }
    if (typeof navigator === 'undefined' || !navigator.geolocation) { set({ permission: 'unsupported' }); return; }
    let active = true;
    let status: PermissionStatus | null = null;
    const apply = (state: PermissionState) => {
      if (!active) return;
      if (state === 'granted') { set({ permission: 'granted' }); setWatching(true); }
      else if (state === 'denied') { set({ permission: 'denied', position: null }); setWatching(false); }
      else set({ permission: 'unknown' });
    };
    navigator.permissions?.query({ name: 'geolocation' }).then(result => {
      status = result;
      apply(result.state);
      result.onchange = () => apply(result.state);
    }).catch(() => { /* no Permissions API: wait for an explicit request */ });
    return () => { active = false; if (status) status.onchange = null; };
  }, [signedIn, set]);

  // An explicit request from the filters: this is what shows the browser prompt.
  useEffect(() => {
    if (!signedIn || !requested || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      set({ position: [coords.latitude, coords.longitude], permission: 'granted' });
      setWatching(true);
    }, error => {
      if (error.code === error.PERMISSION_DENIED) set({ permission: 'denied', position: null });
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }, [signedIn, requested, set]);

  useEffect(() => {
    if (!watching || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(({ coords }) => {
      set({ position: [coords.latitude, coords.longitude], permission: 'granted' });
    }, error => {
      if (error.code === error.PERMISSION_DENIED) { set({ permission: 'denied', position: null }); setWatching(false); }
    }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 30000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [watching, set]);

  // The alert-sharing tracker may already know where the user is.
  useEffect(() => {
    if (signedIn && shared && !useNearby.getState().position) set({ position: shared });
  }, [signedIn, shared, set]);
  return null;
}
