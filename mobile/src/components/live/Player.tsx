import '@/constants/theme'; // sets up text size and screen colours before this file's styles are built
import { useImperativeHandle, useRef, type ComponentRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { PLAYER_HTML } from './playerHtml';

export type PlayerIn = { type: 'config'; iceServers: unknown[]; relay: boolean } | { type: 'offer' | 'ice'; payload: unknown } | { type: 'close' } | { type: 'sound'; on: boolean };
export type PlayerOut = { type: 'answer' | 'ice'; payload: unknown } | { type: 'status'; pc: string; media: boolean; muted: boolean };
export type PlayerHandle = { send: (m: PlayerIn) => void };

const SOURCE = { html: PLAYER_HTML, baseUrl: 'https://eschool.local/' };

/** The teacher's picture and voice (phones): the player page in a web view, which plays without a tap. */
export function LivePlayer({ ref, onMessage }: { ref: Ref<PlayerHandle>; onMessage: (m: PlayerOut) => void }) {
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const ready = useRef(false);
  const waiting = useRef<PlayerIn[]>([]);
  const deliver = (m: PlayerIn) => web.current?.injectJavaScript(`window.__live && window.__live(${JSON.stringify(m)});true;`);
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
      allowsFullscreenVideo
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      scrollEnabled={false}
      // the player never goes anywhere
      onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:') || r.url.startsWith('https://eschool.local')}
      onLoadEnd={() => {
        ready.current = true;
        waiting.current.splice(0).forEach(deliver);
      }}
      onMessage={(e) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data) as PlayerOut);
        } catch {
          // not ours
        }
      }}
    />
  );
}

const BG = '#0F1626';
const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: BG } });
