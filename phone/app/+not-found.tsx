// A link the app does not know (an old widget, a mistyped one): Home, never a dead page.
import { Redirect } from 'expo-router';

export default function NotFound() {
  return <Redirect href="/" />;
}
