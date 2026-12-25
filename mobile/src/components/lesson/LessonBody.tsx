import '@/constants/theme'; // sets up text size and screen colours before this file's styles are built
import * as WebBrowser from 'expo-web-browser';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { LESSON_BG, lessonHtml } from './lessonHtml';

export type LessonMessage = { type: 'progress'; value: number } | { type: 'test' } | { type: 'link'; href: string };

/** A lesson's HTML in a web view (phones). Links open in the in-app browser; the page itself never navigates away. */
export function LessonBody({ html, accent, cta, onMessage }: { html: string; accent: string; cta: string; onMessage: (m: LessonMessage) => void }) {
  const source = useMemo(() => ({ html: lessonHtml(html, { accent, cta }) }), [html, accent, cta]);
  return (
    <WebView
      source={source}
      originWhitelist={['*']}
      style={styles.web}
      containerStyle={{ backgroundColor: LESSON_BG }}
      javaScriptEnabled
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      decelerationRate="normal"
      // the lesson page loads itself (about:/data:); it never navigates to a web address (links come as messages)
      onShouldStartLoadWithRequest={(r) => !/^(https?|file|intent|javascript):/i.test(r.url)}
      onMessage={(e) => {
        try {
          const m = JSON.parse(e.nativeEvent.data) as LessonMessage;
          if (m.type === 'link') void WebBrowser.openBrowserAsync(m.href);
          else onMessage(m);
        } catch {
          // not ours
        }
      }}
    />
  );
}

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: LESSON_BG } });
