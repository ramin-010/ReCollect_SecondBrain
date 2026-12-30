// The one door to the phone's own parts (PHONE_APP_RN_PLAN P4). The screens ask this and nothing
// else about the device. The Android side is the local module modules/kaaga-device (KaagaDevice
// over the carried Java). Where a build has none (Expo Go, the browser, an iPhone for now) the
// door answers "not here" and the rows that need the phone stay hidden.
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { pretendDoor } from './pretend';

export type PermissionKind = 'exactAlarms' | 'notifications' | 'battery' | 'autoStart' | 'notificationAccess' | 'fullScreenAlarm';
export type PermissionState = 'ok' | 'needed' | 'not_asked' | 'unknown';
export type SwitchKey = 'lock' | 'home' | 'hideTitles' | 'notes' | 'reminders' | 'quiet' | 'live';
export type PhoneScreen = 'lock' | 'home';
export type PictureLayout = 'classic' | 'glass' | 'stack';
export type PictureTheme = 'light' | 'dark' | 'system';

export interface DeviceUpdate {
  available: boolean;
  version?: string;
  size?: number;
  notes?: string[];
  checkedAt: number;
  stage: 'idle' | 'checking' | 'downloading' | 'installing' | 'failed';
  progress: number;
  error: string | null;
  canInstall: boolean;
  hidden?: boolean;
}

/** What the phone's side reports about itself (Door.java's state). */
export interface DeviceState {
  version: string;
  connected: boolean;
  /** When it last read the day (ms; 0: never), and the last problem in words. */
  okAt: number;
  failure: string | null;
  busy: boolean;
  voice: boolean;
  lock: boolean;
  home: boolean;
  live: boolean;
  hideTitles: boolean;
  lockStyle: string;
  lockColor: string | null;
  homeStyle: string;
  homeColor: string | null;
  lockLayout: PictureLayout;
  homeLayout: PictureLayout;
  theme: PictureTheme;
  pictureTheme: 'light' | 'dark';
  picturesAt: number;
  liveAllowed: boolean;
  liveActive: boolean;
  widgetPlaced: boolean;
  widgetCanAdd: boolean;
  quiet: boolean;
  /** Minutes after midnight. */
  quietFrom: number;
  quietTo: number;
  notes: boolean;
  reminders: boolean;
  permissions: Partial<Record<PermissionKind, PermissionState>>;
  update: DeviceUpdate;
  /** Whether an alarm could ring now, or the reason it could not (AlarmRule.Start). */
  alarmMay: 'RING' | 'NOT_CONNECTED' | 'REMINDERS_OFF' | 'NOTIFICATIONS_OFF' | 'ALARM_CHANNEL_OFF';
  /** One that sounds, or was silenced and waits for Stop or Snooze. */
  alarm: { id: string; text: string; sounding: boolean } | null;
}

export interface DoorEvent {
  kind: 'changed' | 'heard' | 'voice-none' | 'diagnostics' | 'alarm' | 'shared';
  text: string | null;
}

export interface NativeDoor {
  addListener(name: 'door', fn: (e: DoorEvent) => void): { remove(): void };
  opened(): void;
  state(): string;
  takeShared(): string | null;
  listen(): Promise<string | null>;
  connect(server: string, token: string): void;
  disconnect(): Promise<void>;
  refresh(): void;
  answerAlarm(snooze: boolean): void;
  setBars(ground: string): void;
  setSwitch(key: SwitchKey, on: boolean): void;
  setScreenDesign(screen: PhoneScreen, layout: PictureLayout, style: string, color: string | null): void;
  setPictureTheme(theme: PictureTheme): void;
  addWidget(): void;
  openLivePicker(): void;
  openPermission(kind: PermissionKind): void;
  sendDiagnostics(): void;
  pickTime(which: 'from' | 'to'): void;
  checkUpdate(api: string, now: boolean): void;
  startUpdate(): void;
  allowInstalls(): void;
  hideUpdate(): void;
}

const native: NativeDoor | null = Platform.OS === 'android' ? requireOptionalNativeModule<NativeDoor>('KaagaDevice') : pretendDoor();

type Recognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
};

/** The browser's own recognizer, where there is one (the laptop's view of the app). */
function webRecognizer(): (new () => Recognition) | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// ── The state, read again whenever the phone's side says that something changed ─────────────

function read(): DeviceState | null {
  if (!native) return null;
  try {
    const s = JSON.parse(native.state()) as DeviceState;
    return s.version ? s : null;
  } catch {
    return null;
  }
}
let state: DeviceState | null = read();
const listeners = new Set<() => void>();
const eventListeners = new Set<(e: DoorEvent) => void>();
native?.addListener('door', (e) => {
  state = read();
  listeners.forEach((l) => l());
  eventListeners.forEach((l) => l(e));
});

/** The phone's state, live; null where the phone's parts are not in the build. */
export function useDevice(): DeviceState | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
    () => state,
  );
}

/** The phone's state now, for something done once (a screen that shows it uses `useDevice`). */
export const readDevice = (): DeviceState | null => state;

/** The phone's events (an alarm to show, text shared in, diagnostics sent). */
export function useDoorEvents(fn: (e: DoorEvent) => void): void {
  useEffect(() => {
    eventListeners.add(fn);
    return () => {
      eventListeners.delete(fn);
    };
  }, [fn]);
}

/** Calls the phone; never throws into a screen. */
const tell = (fn: (door: NativeDoor) => void): void => {
  if (!native) return;
  try {
    fn(native);
  } catch {
    // The phone's side refused: its state, read next, says how things are.
  }
};

export const KaagaDevice = {
  /** The phone's own parts (pictures, widget, alarms, notifications) are in this build. */
  here: native !== null,

  /** The mic can hear. Never shown otherwise. */
  get voice(): boolean {
    return (native !== null && state?.voice === true) || webRecognizer() !== null;
  },

  /** Listens once and answers the words heard, or null (nothing heard, refused, not here). */
  async listen(): Promise<string | null> {
    if (native && Platform.OS !== 'web') return native.listen().catch(() => null);
    const Rec = webRecognizer();
    if (!Rec) return null;
    return new Promise((resolve) => {
      const rec = new Rec();
      let heard: string | null = null;
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        heard = e.results[0]?.[0]?.transcript?.trim() || null;
      };
      rec.onerror = () => resolve(null);
      rec.onend = () => resolve(heard);
      try {
        rec.start();
      } catch {
        resolve(null);
      }
    });
  },

  opened: () => tell((d) => d.opened()),
  takeShared(): string | null {
    try {
      return native?.takeShared() ?? null;
    } catch {
      return null;
    }
  },
  connect: (server: string, token: string) => tell((d) => d.connect(server, token)),
  async disconnect(): Promise<void> {
    if (native) await native.disconnect().catch(() => undefined);
  },
  refresh: () => tell((d) => d.refresh()),
  answerAlarm: (snooze: boolean) => tell((d) => d.answerAlarm(snooze)),
  setBars: (ground: string) => tell((d) => d.setBars(ground)),
  setSwitch: (key: SwitchKey, on: boolean) => tell((d) => d.setSwitch(key, on)),
  setScreenDesign: (screen: PhoneScreen, layout: PictureLayout, style: string, color: string | null) => tell((d) => d.setScreenDesign(screen, layout, style, color)),
  setPictureTheme: (theme: PictureTheme) => tell((d) => d.setPictureTheme(theme)),
  addWidget: () => tell((d) => d.addWidget()),
  openLivePicker: () => tell((d) => d.openLivePicker()),
  openPermission: (kind: PermissionKind) => tell((d) => d.openPermission(kind)),
  sendDiagnostics: () => tell((d) => d.sendDiagnostics()),
  pickTime: (which: 'from' | 'to') => tell((d) => d.pickTime(which)),
  checkUpdate: (api: string, now: boolean) => tell((d) => d.checkUpdate(api, now)),
  startUpdate: () => tell((d) => d.startUpdate()),
  allowInstalls: () => tell((d) => d.allowInstalls()),
  hideUpdate: () => tell((d) => d.hideUpdate()),
};
