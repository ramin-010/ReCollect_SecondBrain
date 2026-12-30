# Kaaga's phone app (Android)

Kaaga on the phone: today at a glance, the conversation, your library, what Kaaga follows for you, and the day on the lock and home screens. Built with Expo (React Native) and TypeScript; the parts only a phone has (alarms, wallpapers, widget, notifications, updates) are one local module in Java and Kotlin. It talks to Kaaga's backend and opens notes from the web app.

## Folders

| Folder | What is in it |
|---|---|
| `app/` | The screens, one file each (expo-router: the file's name is its address) |
| `src/parts/` | What the screens are made of: text, buttons, groups, sheets, the message field |
| `src/theme/` | The four looks (Paper and Slate, light and dark) as data |
| `src/api/` | Every call the app makes, and the fields it reads |
| `src/data/` | The kept copy of each screen's data, and who is signed in |
| `src/device/` | The one door to the phone's own parts |
| `modules/kaaga-device/` | Those parts, and the tests of their rules |
| `android/` | The Android project. It is edited by hand: do not run `expo prebuild` over it |
| `scripts/` | The build, and the checks |

## Working on a screen

No phone and no Android tools are needed. With the dev database and the web app running:

```sh
npm install
node scripts/serve.mjs          # the backend from ../backend on port 8012, with a scripted chat and no background jobs
node scripts/serve.mjs metro    # the app on http://localhost:5173, talking to it
```

Open it in a window 360 by 780. `?look=slate-dark` holds one of the four looks; `?device=1` pretends to be a connected phone (`off`: not connected, `alarm`: one that rings), so its rows can be seen.

## Checks

| Command | What it proves |
|---|---|
| `npm run typecheck`, `npm test` | Types, the pure logic, and that every look can be read (4.5 to 1) |
| `node scripts/check-java.mjs` | The Java compiles, and the alarm's and the pictures' rules hold |
| `node scripts/walk-home.mjs`, `walk-rest`, `walk-looks`, `walk-phone` | Every screen used the way a person uses it, in the browser. They need the two servers above, one at a time |
| `tests/integration/phone-app-contract.test.ts` in the backend | The backend still sends every field the app reads |

Alarms, wallpapers, the widget, notifications and the mic are only real on a phone.

## Building

The tools live in `.toolchain/` (JDK 17, the Android SDK with NDK, Gradle); nothing on the computer is changed.

```sh
bash scripts/build-android.sh qa        # "Kaaga QA", beside the real app, on this computer's servers
bash scripts/build-android.sh release   # the real app
```

The QA app reaches the computer over the cable: `adb reverse tcp:8002 tcp:8002` and `adb reverse tcp:3005 tcp:3005`. A build needs about 3 GB of free memory.

The signing key is read from `../android/keys/`, which is not in git. **Back that folder up:** Android installs an update only when the same key signed it.

## Releasing an update

1. Raise `kaagaVersion` in `android/build.gradle`, and `version` in `app.json` and `package.json` to match.
2. Write one to three short lines for that version in `release-notes.json`. People read them under "is ready".
3. `bash scripts/build-android.sh release`. It leaves `release/kaaga.apk` and `release/kaaga.json`, and stops if the app carries the wrong server or the versions differ.
4. Put both files in one folder on the server, outside git, and start the backend with `KAAGA_APK_PATH` set to that `kaaga.apk`. For the next release, replace both files; no restart is needed.
5. `GET /phone/kaaga.json` now names the new build. Each phone finds it within 12 hours, or when Settings opens, and offers **Update**. Nothing downloads before that tap.

- **To stop offering a version,** take `kaaga.json` away.
- **To undo a bad release,** build again with the fix under a new version. Android refuses a lower build.
- The app before this one (`app.recollect.phone`) ignores these files: it has to be removed and this one installed.
