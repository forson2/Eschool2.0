import '@/constants/theme'; // sets up text size and screen colours before this file's styles are built
import { useImperativeHandle, useRef, type ComponentRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { CALL_HTML } from './callHtml';

export type Me = { id: number; name: string };
type Setup = { api: string; token: string; iceServers: unknown[]; me: Me };
export type CallIn =
  | (Setup & { type: 'start'; kind: 'audio' | 'video'; callee: number })
  | (Setup & { type: 'answer'; id: number })
  | (Setup & { type: 'startGroup'; kind: 'audio' | 'video'; ids: number[]; title: string })
  | (Setup & { type: 'join'; id: number; kind: 'audio' | 'video' })
  | { type: 'token'; token: string }
  | { type: 'mic' | 'cam'; on: boolean }
  | { type: 'invite'; ids: number[] }
  | { type: 'flip' | 'end' | 'play' };
export type Member = { id: number; name: string; status: string; muted: boolean; cam_off: boolean; is_me: boolean; avatar_url: string | null };
export type CallOut =
  | { type: 'state'; state: 'calling' | 'ringing' | 'connecting' | 'connected' | 'reconnecting'; since?: number }
  | { type: 'call'; id: number }
  | { type: 'members'; list: Member[]; title: string; kind: 'audio' | 'video' }
  | { type: 'pill'; text: string }
  | { type: 'invited'; problems: string[] }
  | { type: 'ended'; message: string };
export type CallHandle = { send: (m: CallIn) => void };

const SOURCE = { html: CALL_HTML, baseUrl: 'https://eschool.local/' };

/** A call's sound and pictures (phones): the call page in a web view, which may use the camera and microphone. */
export function CallView({ ref, onMessage }: { ref: Ref<CallHandle>; onMessage: (m: CallOut) => void }) {
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const ready = useRef(false);
  const waiting = useRef<CallIn[]>([]);
  const deliver = (m: CallIn) => web.current?.injectJavaScript(`window.__call && window.__call(${JSON.stringify(m)});true;`);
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
          onMessage(JSON.parse(e.nativeEvent.data) as CallOut);
        } catch {
          // not ours
        }
      }}
    />
  );
}

const BG = '#101828';
const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: BG } });
