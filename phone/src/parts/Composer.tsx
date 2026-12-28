// The field at the bottom: a real field and a real mic. What is typed or said here is sent from
// here. When a reply is about something (Kaaga's note, a question, a row), a small line above
// the field says what, and can be taken off.
import { ArrowUp, Mic, Square, X } from 'lucide-react-native';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, TextInput, View, type KeyboardEvent } from 'react-native';
import { KaagaDevice } from '../device';
import { space, type, useTheme } from '../theme';
import { Press, T, webNoOutline } from './base';

export interface ComposerHandle {
  focus: () => void;
  setText: (text: string) => void;
}

interface Props {
  placeholder: string;
  /** Answers true when the words were taken (the field empties), false to keep them. */
  onSend: (text: string) => Promise<boolean>;
  busy: boolean;
  onStop: () => void;
  /** What the next message is about, or null. */
  about?: string | null;
  onClearAbout?: () => void;
  initialText?: string;
}

const MAX_HEIGHT = 128;

export const Composer = forwardRef<ComposerHandle, Props>(function Composer({ placeholder, onSend, busy, onStop, about, onClearAbout, initialText = '' }, ref) {
  const { c } = useTheme();
  const [text, setText] = useState(initialText);
  const [height, setHeight] = useState(48);
  const [listening, setListening] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const sending = useRef(false);

  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), setText }), []);

  const send = async (words = text) => {
    const clean = words.trim();
    if (!clean || busy || sending.current) return;
    sending.current = true;
    setText('');
    setHeight(48);
    const taken = await onSend(clean).catch(() => false);
    sending.current = false;
    // Not sent (no connection): his words go back into the field.
    if (!taken) setText((now) => (now ? now : clean));
  };

  // The mic: said into an empty field, the words are the message and go at once; said after typed
  // words, they join them and wait for Send.
  const speak = async () => {
    if (listening) return;
    setListening(true);
    const heard = await KaagaDevice.listen();
    setListening(false);
    if (!heard) return;
    if (text.trim()) setText((t) => `${t.trimEnd()} ${heard}`);
    else void send(heard);
  };

  const canSend = text.trim().length > 0;
  const lines = Platform.OS === 'web' ? text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 30)), 0) : 1;
  const fieldHeight = Platform.OS === 'web' ? Math.min(MAX_HEIGHT, 48 + (lines - 1) * 23) : height;
  return (
    <View style={{ backgroundColor: c.ground, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 }}>
      {about ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4, paddingLeft: 18 }}>
          <T v="meta" c="ink2" numberOfLines={1} style={{ flex: 1 }} testID="composer-about">
            {about}
          </T>
          <Press label="Not about this" onPress={onClearAbout} feedback="fade" testID="composer-about-clear" hitSlop={8} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
            <X size={16} color={c.ink3} strokeWidth={1.75} />
          </Press>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: c.tint, flexDirection: 'row', alignItems: 'flex-end', paddingLeft: 18, paddingRight: 0 }}>
          <TextInput
            ref={input}
            testID="composer-field"
            value={text}
            onChangeText={setText}
            placeholder={listening ? 'Listening…' : placeholder}
            placeholderTextColor={c.ink3}
            selectionColor={c.accentFill}
            accessibilityLabel={placeholder}
            multiline
            maxLength={4000}
            maxFontSizeMultiplier={1.4}
            // The field fits its words, up to five lines. (The browser reports its own height back as the content's, so there the lines are counted.)
            onContentSizeChange={(e) => {
              if (Platform.OS !== 'web') setHeight(Math.min(MAX_HEIGHT, Math.max(48, Math.ceil(e.nativeEvent.contentSize.height) + 4)));
            }}
            // On the laptop Enter sends (Shift+Enter makes a new line); on a phone Enter is a new line.
            onKeyPress={(e) => {
              const k = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
              if (Platform.OS === 'web' && k.key === 'Enter' && !k.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            style={[type.body, { flex: 1, color: c.ink1, height: fieldHeight, maxHeight: MAX_HEIGHT, paddingTop: 13, paddingBottom: 13, paddingHorizontal: 0, textAlignVertical: 'center' }, webNoOutline]}
          />
          {KaagaDevice.voice ? (
            <Press label={listening ? 'Listening' : 'Speak'} onPress={() => void speak()} feedback="fade" testID="composer-mic" style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Mic size={20} color={listening ? c.accent : c.ink2} strokeWidth={1.75} />
            </Press>
          ) : null}
          {busy ? (
            <Press label="Stop" onPress={onStop} feedback="fade" testID="composer-stop" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.main, alignItems: 'center', justifyContent: 'center' }}>
                <Square size={12} color={c.mainInk} strokeWidth={2} fill={c.mainInk} />
              </View>
            </Press>
          ) : canSend || !KaagaDevice.voice ? (
            // Send comes with the words. (Without a mic it is always there, quiet until there is something to send.)
            <Press label="Send" onPress={() => void send()} disabled={!canSend} feedback="fade" testID="composer-send" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: canSend ? c.main : c.tint2, alignItems: 'center', justifyContent: 'center' }}>
                <ArrowUp size={19} color={canSend ? c.mainInk : c.ink2} strokeWidth={2.25} />
              </View>
            </Press>
          ) : null}
        </View>
      </View>
    </View>
  );
});

/** Whether the keyboard is up, and how tall it is. (Never in the browser view.) */
export function useKeyboard(): { shown: boolean; height: number } {
  const [k, setK] = useState({ shown: false, height: 0 });
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e: KeyboardEvent) => setK({ shown: true, height: e.endCoordinates.height }));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setK({ shown: false, height: 0 }));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return k;
}
