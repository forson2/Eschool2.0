import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Tokens are kept in the phone's secure storage (Keychain on iOS, Keystore on Android).
 * The web preview of the app has no secure storage, so it falls back to localStorage there.
 */
const isWeb = Platform.OS === 'web';

export async function getItem(key: string): Promise<string | null> {
  if (isWeb) {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

export async function setItem(key: string, value: string | null): Promise<void> {
  if (isWeb) {
    try {
      if (value === null) globalThis.localStorage?.removeItem(key);
      else globalThis.localStorage?.setItem(key, value);
    } catch {
      // storage blocked: the user just stays signed in until the page closes
    }
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}
