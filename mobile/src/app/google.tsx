import * as WebBrowser from 'expo-web-browser';
import { Redirect } from 'expo-router';

import { useSession } from '@/lib/session';

/**
 * Where Google sign-in comes back to (eschool://google?handoff=...). The sign-in screen is already waiting for this
 * link and finishes signing in; this screen only closes the browser window on the web and moves on.
 */
WebBrowser.maybeCompleteAuthSession();

export default function GoogleReturn() {
  const { user } = useSession();
  return <Redirect href={user ? '/' : '/sign-in'} />;
}
