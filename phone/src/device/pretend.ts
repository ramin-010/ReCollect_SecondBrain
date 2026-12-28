// A pretend phone for the laptop's browser view, only in a development build and only when the
// address asks for it (?device=1; ?device=off for one not connected; ?device=alarm for one that
// rings). It lets the rows that need the phone be seen and touched before there is a phone.
// It does nothing to any device, and a built app never has it.
import type { DeviceState, DoorEvent, NativeDoor } from './index';

export function pretendDoor(): NativeDoor | null {
  if (!__DEV__ || typeof window === 'undefined' || !window.location?.search) return null;
  const how = /[?&]device=(1|off|alarm)/.exec(window.location.search)?.[1];
  if (!how) return null;
  const now = Date.now();
  let s: DeviceState = {
    version: '1.0.0',
    connected: how !== 'off',
    okAt: now - 4 * 60_000,
    failure: null,
    busy: false,
    voice: true,
    lock: true,
    home: false,
    live: false,
    hideTitles: false,
    lockStyle: 'glow',
    lockColor: null,
    homeStyle: 'glow',
    homeColor: null,
    lockLayout: 'glass',
    homeLayout: 'classic',
    theme: 'system',
    pictureTheme: 'dark',
    picturesAt: now - 50 * 60_000,
    liveAllowed: false,
    liveActive: false,
    widgetPlaced: false,
    widgetCanAdd: true,
    quiet: true,
    quietFrom: 23 * 60,
    quietTo: 7 * 60,
    notes: true,
    reminders: true,
    permissions: { exactAlarms: 'not_asked', notifications: 'ok', battery: 'needed', autoStart: 'unknown', notificationAccess: 'needed', fullScreenAlarm: 'ok' },
    update: { available: false, checkedAt: now - 20 * 60_000, stage: 'idle', progress: 0, error: null, canInstall: true },
    alarmMay: 'RING',
    alarm: how === 'alarm' ? { id: 'r1', text: 'Take the medicine', sounding: false } : null,
  };
  const fns = new Set<(e: DoorEvent) => void>();
  const change = (next: Partial<DeviceState>, kind: DoorEvent['kind'] = 'changed') => {
    s = { ...s, ...next };
    fns.forEach((f) => f({ kind, text: kind === 'diagnostics' ? 'sent' : null }));
  };
  const busyFor = (next: Partial<DeviceState>) => {
    change({ busy: true });
    setTimeout(() => change({ busy: false, okAt: Date.now(), ...next }), 900);
  };
  return {
    addListener: (_name, fn) => {
      fns.add(fn);
      return { remove: () => fns.delete(fn) };
    },
    opened: () => undefined,
    state: () => JSON.stringify(s),
    takeShared: () => null,
    listen: async () => null,
    connect: () => busyFor({ connected: true }),
    disconnect: async () => change({ connected: false }),
    refresh: () => busyFor({}),
    answerAlarm: () => change({ alarm: null }),
    setBars: () => undefined,
    setSwitch: (key, on) => change({ [key]: on } as Partial<DeviceState>),
    setScreenDesign: (screen, layout, style, color) => busyFor(screen === 'lock' ? { lock: true, lockLayout: layout, lockStyle: style, lockColor: color } : { home: true, homeLayout: layout, homeStyle: style, homeColor: color }),
    setPictureTheme: (theme) => change({ theme }),
    addWidget: () => change({ widgetPlaced: true }),
    openLivePicker: () => change({ liveActive: true }),
    openPermission: (kind) => change({ permissions: { ...s.permissions, [kind]: 'ok' } }),
    sendDiagnostics: () => change({}, 'diagnostics'),
    pickTime: () => undefined,
    checkUpdate: () => change({ update: { ...s.update, checkedAt: Date.now() } }),
    startUpdate: () => undefined,
    allowInstalls: () => undefined,
    hideUpdate: () => undefined,
  };
}
