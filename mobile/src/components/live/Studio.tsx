import '@/constants/theme'; // sets up text size and screen colours before this file's styles are built
import { useImperativeHandle, useRef, type ComponentRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { STUDIO_HTML } from './studioHtml';

export type StudioIn =
  | { type: 'config'; iceServers: unknown[]; name: string; api: string; cid: number; token: string }
  | { type: 'token'; token: string }
  | { type: 'record' }
  | { type: 'recstop'; id: number }
  | { type: 'connect'; to: number }
  | { type: 'answer' | 'ice'; from: number; payload: unknown }
  | { type: 'bye'; from: number }
  | { type: 'keep'; ids: number[] }
  | { type: 'cam' | 'mic'; on: boolean }
  | { type: 'flip' | 'stop' };
export type StudioOut =
  | { type: 'signal'; to: number; kind: 'offer' | 'ice'; payload: unknown }
  | { type: 'checks'; cam: string; mic: string; heard: string; facing: string }
  | { type: 'level'; v: number }
  | { type: 'peers'; states: Record<string, string> }
  | { type: 'rec'; on: boolean; failed: number }
  | { type: 'recstopped'; id: number };
export type StudioHandle = { send: (m: StudioIn) => void };

const SOURCE = { html: STUDIO_HTML, baseUrl: 'https://eschool.local/' };

/** The teacher's camera and microphone (phones): the studio page in a web view, which may use them. */
export function LiveStudio({ ref, onMessage }: { ref: Ref<StudioHandle>; onMessage: (m: StudioOut) => void }) {
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const ready = useRef(false);
  const waiting = useRef<StudioIn[]>([]);
  const deliver = (m: StudioIn) => web.current?.injectJavaScript(`window.__studio && window.__studio(${JSON.stringify(m)});true;`);
  useImperativeHandle(ref, () => ({
    send: (m) => {
      if (ready.current) deliver(m);
      else waiting.current.push(m);
    },
  }));
  return (
    <WebView
      ref={web}
      source={SOURCE}
      originWhitelist={['*']}
      style={styles.web}
      containerStyle={{ backgroundColor: BG }}
      javaScriptEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      // the camera and microphone: Android asks the person the first time; iOS uses the app's permission
      mediaCapturePermissionGrantType="grant"
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      scrollEnabled={false}
      onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:') || r.url.startsWith('https://eschool.local')}
      onLoadEnd={() => {
        ready.current = true;
        waiting.current.splice(0).forEach(deliver);
      }}
      onMessage={(e) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data) as StudioOut);
        } catch {
          // not ours
        }
      }}
    />
  );
}

const BG = '#0F1626';
const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: BG } });
