import '@/constants/theme'; // sets up text size and screen colours before this file's styles are built
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { API_URL } from '@/lib/config';
import type { Kind } from '@/lib/resources';

import { viewerHtml } from './viewerHtml';

export type ViewerMessage = { type: 'error' } | { type: 'pages'; value: number };

/** A resource file in a web view (phones): the player, the PDF pages or the document viewer. It never navigates away. */
export function ResourceViewer({ kind, ext, url, title, onMessage }: { kind: Kind; ext: string; url: string; title: string; onMessage: (m: ViewerMessage) => void }) {
  const source = useMemo(() => ({ html: viewerHtml({ kind, ext, url, title }), baseUrl: API_URL }), [kind, ext, url, title]);
  return (
    <WebView
      source={source}
      originWhitelist={['*']}
      style={styles.web}
      containerStyle={{ backgroundColor: BG }}
      javaScriptEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      // the page itself only loads once; frames inside it (Google's viewer) may load their own pages
      onShouldStartLoadWithRequest={(r) => r.isTopFrame === false || r.url.startsWith('about:') || r.url.startsWith('data:') || r.url.replace(/\/$/, '') === API_URL.replace(/\/$/, '')}
      onMessage={(e) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data) as ViewerMessage);
        } catch {
          // not ours
        }
      }}
    />
  );
}

const BG = '#0F1626';
const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: BG } });
