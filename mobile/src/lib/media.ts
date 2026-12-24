import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Asks Android for the microphone (and the camera for video) before a call or the live studio opens. Inside the app
 * the call page runs in a web view: the page is allowed by the web view, but in the store build Android itself must
 * have said yes first (Expo Go has its own). iPhones ask by themselves, with the words in app.json. A "no" is
 * respected: the call screen then says it can't reach the microphone or camera.
 */
export async function askMedia(video: boolean): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const want = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, ...(video ? [PermissionsAndroid.PERMISSIONS.CAMERA] : [])];
  try {
    const r = await PermissionsAndroid.requestMultiple(want);
    return want.every((p) => r[p] === PermissionsAndroid.RESULTS.GRANTED);
  } catch {
    return false;
  }
}
