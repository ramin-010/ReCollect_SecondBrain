// Sign in, a new account, a new password: the web app's own pages (recollect/app/(auth)), native. The same picture, the
// same words, the same fields, on the same white. Google comes after 1.0 (his word), so there is no choice of ways here:
// the form is the first thing. It ends on Home and nowhere else.
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Linking, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Eye, EyeOff } from 'lucide-react-native';
import { API_BASE, ApiError, TEST_BUILD, WEB_BASE, api } from '@/api';
import { useSession } from '@/data/session';
import { DayPicture } from '@/parts/DayPicture';
import { useKeyboard } from '@/parts/Composer';
import { KaagaMark } from '@/parts/KaagaMark';
import { Screen } from '@/parts/Screen';
import { IconButton, Press, T, webNoOutline } from '@/parts/base';
import { WORD_PATH } from '@/parts/wordmark';
import { OneLook, fonts, type, useTheme } from '@/theme';

type Step = 'sign-in' | 'forgot' | 'reset' | 'sign-up' | 'verify';
type FieldName = 'name' | 'email' | 'password' | 'code';

const EMAIL = 'Enter your email address, like you@example.com.';
const CODE = 'The code is 6 digits.';

const words = (err: unknown, fallback: string): string => {
  if (err instanceof ApiError) {
    if (err.offline) return 'No connection to Kaaga. Check the internet and try again.';
    if (err.status === 429) return 'Too many tries. Wait a minute, then try again.';
    if (/wrong password/i.test(err.message)) return 'That password isn’t right. Try again, or tap “Forgot password?”.';
    return err.message || fallback;
  }
  return fallback;
};

/** The logo as the web's sidebar draws it: the mark and the word. */
function Logo() {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel="Kaaga" style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <KaagaMark size={27} />
      <Svg width={50} height={20} viewBox="-12 -142 503.2 204">
        <Path d={WORD_PATH} fill={c.ink1} />
      </Svg>
    </View>
  );
}

function Link({ title, onPress, ink, testID }: { title: string; onPress: () => void; ink?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Press label={title} role="link" feedback="fade" onPress={onPress} hitSlop={12} testID={testID}>
      <T v="ui" c={ink ? 'ink1' : 'ink3'} style={[{ fontFamily: fonts.sansMedium }, ink ? { textDecorationLine: 'underline', textDecorationColor: c.lineStrong } : null]}>
        {title}
      </T>
    </Press>
  );
}

function AuthField({ label, aside, error, hint, right, ref, ...rest }: TextInputProps & { label: string; aside?: ReactNode; error?: string | null; hint?: string; right?: ReactNode; ref?: React.Ref<ComponentRef<typeof TextInput>> }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <T v="ui" c="ink2" style={{ fontFamily: fonts.sansMedium }}>
          {label}
        </T>
        {aside}
      </View>
      {/* The ring stands outside the field, so nothing moves when it comes. */}
      <View style={{ margin: -3, padding: 3, borderRadius: 13, backgroundColor: focus ? c.accentTint : 'transparent' }}>
        <View style={{ height: 48, borderRadius: 10, borderWidth: 1, borderColor: error ? c.danger : focus ? c.accentFill : c.lineStrong, backgroundColor: c.ground, flexDirection: 'row', alignItems: 'center', paddingLeft: 13, paddingRight: right ? 1 : 13 }}>
          <TextInput
            ref={ref}
            accessibilityLabel={label}
            placeholderTextColor={c.icon}
            selectionColor={c.accentFill}
            maxFontSizeMultiplier={1.4}
            autoCapitalize="none"
            autoCorrect={false}
            {...rest}
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            style={[type.body, { flex: 1, height: 46, padding: 0, lineHeight: undefined, color: c.ink1 }, webNoOutline, rest.style]}
          />
          {right}
        </View>
      </View>
      {error ? (
        <T v="meta" c="danger" accessibilityLiveRegion="polite" style={{ marginTop: 7 }} testID="sign-error">
          {error}
        </T>
      ) : hint ? (
        <T v="meta" c="ink3" style={{ marginTop: 7 }}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

function Form() {
  const { c } = useTheme();
  const { signIn, enter } = useSession();
  const keyboard = useKeyboard();
  const [step, setStep] = useState<Step>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  /** What is wrong, and under which field it stands. */
  const [wrong, setWrong] = useState<{ at: FieldName; text: string } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const mail = email.trim();
  const go = (next: Step) => {
    setStep(next);
    setWrong(null);
    setSaid(null);
    setShow(false);
    setCode('');
    // The password typed for a new account is still needed once its code comes.
    if (next !== 'verify') setPassword('');
  };
  const missing = (): { at: FieldName; text: string } | null => {
    if (step === 'sign-up' && !name.trim()) return { at: 'name', text: 'Enter your name.' };
    if ((step === 'sign-in' || step === 'forgot' || step === 'sign-up') && !/^\S+@\S+\.\S+$/.test(mail)) return { at: 'email', text: EMAIL };
    if ((step === 'reset' || step === 'verify') && !/^\d{6}$/.test(code.trim())) return { at: 'code', text: CODE };
    if (step === 'sign-in' && !password) return { at: 'password', text: 'Enter your password.' };
    if ((step === 'sign-up' || step === 'reset') && password.length < 8) return { at: 'password', text: 'Use at least 8 characters.' };
    return null;
  };
  const LAST: Record<Step, FieldName> = { 'sign-in': 'password', forgot: 'email', reset: 'code', 'sign-up': 'email', verify: 'code' };

  const submit = async () => {
    if (busy) return;
    const gap = missing();
    setWrong(gap);
    setSaid(null);
    if (gap) return;
    setBusy(true);
    try {
      if (step === 'sign-in') await signIn(mail, password);
      else if (step === 'forgot') {
        await api.forgotPassword(mail);
        go('reset');
      } else if (step === 'reset') {
        await api.resetPassword(mail, code.trim(), password);
        await signIn(mail, password);
      } else if (step === 'sign-up') {
        await api.preSignup({ name: name.trim(), email: mail, password });
        go('verify');
      } else {
        const user = await api.verifySignup(mail, code.trim());
        // The phone's own time zone, so the days and reminders are theirs from the first one. (Profile can change it.)
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (timezone) await api.setTimezone(timezone).catch(() => undefined);
        await enter(user);
      }
    } catch (err) {
      setWrong({ at: LAST[step], text: words(err, 'Something went wrong. Try again in a moment.') });
    } finally {
      setBusy(false);
    }
  };
  const again = async () => {
    if (busy) return;
    setBusy(true);
    setWrong(null);
    try {
      if (step === 'reset') await api.forgotPassword(mail);
      else await api.preSignup({ name: name.trim(), email: mail, password });
      setSaid('A new code is on its way.');
    } catch (err) {
      setWrong({ at: 'code', text: words(err, 'Couldn’t send a new code. Try again in a moment.') });
    } finally {
      setBusy(false);
    }
  };
  const at = (field: FieldName) => (wrong?.at === field ? wrong.text : null);

  const heading = { 'sign-in': 'Welcome back', forgot: 'Reset your password', reset: 'Enter the code', 'sign-up': 'Create your account', verify: 'Check your email' }[step];
  const sub = {
    'sign-in': 'Sign in with your email and password.',
    forgot: 'We’ll email you a 6-digit code to set a new one.',
    reset: `We sent a 6-digit code to ${mail}.`,
    'sign-up': 'Your name, your email and a password.',
    verify: `We sent a 6-digit code to ${mail}.`,
  }[step];
  const main = { 'sign-in': 'Sign in', forgot: 'Send the code', reset: 'Set new password', 'sign-up': 'Continue', verify: 'Create account' }[step];
  const newPassword = step === 'reset' || step === 'sign-up';

  return (
    <Screen bottomInset>
      <StatusBar style="dark" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: 12 }}>
        {/* While he types, the form has the room. */}
        {keyboard.shown ? null : (
          <View style={{ paddingHorizontal: 10, paddingTop: 10 }}>
            <DayPicture />
          </View>
        )}
        <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 20 }}>
          <Logo />
          <T v="title" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34, marginTop: keyboard.shown ? 20 : 30 }} testID="sign-heading">
            {heading}
          </T>
          <T v="body" c="ink3" style={{ marginTop: 6 }}>
            {sub}
          </T>

          <View style={{ marginTop: 6 }}>
            {step === 'sign-up' ? <AuthField label="Name" value={name} onChangeText={setName} error={at('name')} autoCapitalize="words" autoComplete="name" textContentType="name" returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} testID="name" /> : null}
            {step === 'sign-in' || step === 'forgot' || step === 'sign-up' ? (
              <AuthField
                ref={emailRef}
                label="Email"
                value={email}
                onChangeText={setEmail}
                error={at('email')}
                placeholder="you@example.com"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType={step === 'forgot' ? 'go' : 'next'}
                onSubmitEditing={() => (step === 'forgot' ? void submit() : passwordRef.current?.focus())}
                testID="email"
              />
            ) : null}
            {step === 'reset' || step === 'verify' ? (
              <AuthField label="Code" value={code} onChangeText={setCode} error={at('code')} placeholder="000000" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} style={{ letterSpacing: 5, fontFamily: fonts.sansMedium }} testID="code" />
            ) : null}
            {step === 'sign-in' || newPassword ? (
              <AuthField
                ref={passwordRef}
                label={step === 'reset' ? 'New password' : 'Password'}
                aside={step === 'sign-in' ? <Link title="Forgot password?" onPress={() => go('forgot')} testID="forgot" /> : undefined}
                value={password}
                onChangeText={setPassword}
                error={at('password')}
                hint={newPassword ? 'At least 8 characters.' : undefined}
                secureTextEntry={!show}
                autoComplete={newPassword ? 'new-password' : 'current-password'}
                textContentType={newPassword ? 'newPassword' : 'password'}
                returnKeyType="go"
                onSubmitEditing={() => void submit()}
                testID="password"
                right={<IconButton icon={show ? EyeOff : Eye} label={show ? 'Hide the password' : 'Show the password'} onPress={() => setShow((s) => !s)} testID="show-password" />}
              />
            ) : null}
          </View>
          {said ? (
            <T v="meta" c="ink2" style={{ marginTop: 10 }} testID="sign-said">
              {said}
            </T>
          ) : null}

          <Press label={main} onPress={() => void submit()} disabled={busy} feedback="fade" testID="submit" style={{ height: 48, marginTop: 22, borderRadius: 10, backgroundColor: c.main, alignItems: 'center', justifyContent: 'center' }}>
            <T v="row" c="mainInk" style={{ fontFamily: fonts.sansSemi }}>
              {busy ? 'One moment…' : main}
            </T>
          </Press>

          <View style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: step === 'sign-in' || step === 'sign-up' ? 'flex-start' : 'space-between', gap: 5 }}>
            {step === 'sign-in' || step === 'sign-up' ? (
              <>
                <T v="ui" c="ink3" style={{ fontFamily: fonts.sans }}>
                  {step === 'sign-in' ? 'New to Kaaga?' : 'Already have an account?'}
                </T>
                <Link ink title={step === 'sign-in' ? 'Create an account' : 'Sign in'} onPress={() => go(step === 'sign-in' ? 'sign-up' : 'sign-in')} testID={step === 'sign-in' ? 'to-sign-up' : 'to-sign-in'} />
              </>
            ) : (
              <>
                <Link title={step === 'verify' ? 'Back' : 'Back to sign in'} onPress={() => go(step === 'verify' ? 'sign-up' : 'sign-in')} testID="to-sign-in" />
                {step === 'forgot' ? null : <Link title="Send a new code" onPress={() => void again()} testID="new-code" />}
              </>
            )}
          </View>
          {step === 'sign-up' ? (
            <T v="meta" c="ink3" style={{ marginTop: 14 }}>
              By creating an account you agree to the Terms and the Privacy Policy, below.
            </T>
          ) : null}

          <View style={{ flex: 1, minHeight: 24 }} />
          {keyboard.shown ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
              <Link title="Privacy" onPress={() => void Linking.openURL(`${WEB_BASE}/privacy`)} />
              <Link title="Terms" onPress={() => void Linking.openURL(`${WEB_BASE}/terms`)} />
              {TEST_BUILD ? (
                <T v="small" c="ink3" numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>
                  Test build · {API_BASE.replace(/^https?:\/\//, '')}
                </T>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

export default function SignIn() {
  return (
    <OneLook look="slate" mode="light">
      <Form />
    </OneLook>
  );
}
