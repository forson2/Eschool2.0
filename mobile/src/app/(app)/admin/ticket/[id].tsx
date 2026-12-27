import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AskSheet, Head, Loading, Problem, Row, Tag, s as a, type Ask } from '@/components/admin/parts';
import { tap } from '@/components/auth/Buttons';
import { PillButton } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { SettingsPage, useToast } from '@/components/settings/kit';
import { font, palette, radii } from '@/constants/theme';
import { CAT_WORD, ROLE_WORD, ago, dayTime, errText, useAdmin, useAdminSend, type TicketFull } from '@/lib/admin';

const PRI_TONE = { urgent: 'red', high: 'amber', medium: 'blue', low: 'grey' } as const;
const EVENT_WORD: Record<string, string> = {
  resolved: 'marked it solved', reopened: 'reopened it', changed: 'changed it',
};

/**
 * One support ticket (the old /admin_support ticket view): the whole conversation with private notes and status
 * changes; reply (and solve), add a private note only admins see, solve or reopen it, change its priority or kind,
 * and see the person's other tickets. Opening it marks it as read, as before.
 */
export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, load, refresh, refreshing, now } = useAdmin<{ ticket: TicketFull }>(`/api/admin/support/${id}`);
  const send = useAdminSend();
  const toast = useToast();
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const t = data?.ticket;
  const url = `/api/admin/support/${id}`;

  const act = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await send(url, body);
      toast.show(done);
      if (body.text) setText('');
      await load();
    } catch (e) {
      toast.show(errText(e, 'save that'), true);
    }
    setBusy(false);
  };

  return (
    <SettingsPage title={t ? `Ticket #${t.id}` : 'Ticket'} refreshing={refreshing} onRefresh={refresh}>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!t && !error ? <Loading /> : null}
      {t ? (
        <>
          <View style={[a.card, { padding: 16, gap: 10 }]}>
            <Text style={st.subject}>{t.subject}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Tag label={t.priority} tone={PRI_TONE[t.priority as keyof typeof PRI_TONE] ?? 'grey'} />
              <Tag label={CAT_WORD[t.category] ?? t.category} tone="lilac" />
              {t.status === 'resolved' ? <Tag label="Solved" tone="green" /> : t.waiting_on_person ? <Tag label="Waiting on them" /> : <Tag label="Needs you" tone="amber" />}
            </View>
            <Pressable onPress={() => router.push(`/admin/person/${t.user_id}` as never)} accessibilityRole="button" style={({ pressed }) => [st.from, pressed && { opacity: 0.8 }]}>
              <Text style={a.muted} numberOfLines={2}>
                From <Text style={{ fontFamily: font.textBold, color: palette.ink }}>{t.name}</Text> · {ROLE_WORD[t.role] ?? t.role} · {t.email} · opened {ago(t.created_at, now)}
              </Text>
              <Icon name="chevronRight" size={15} color={palette.inkFaint} />
            </Pressable>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <PillButton label="Message them" tone="quiet" onPress={() => router.push(`/chat/${t.user_id}` as never)} />
              <PillButton
                testID="t-set"
                label="Priority and kind"
                tone="quiet"
                onPress={() =>
                  setAsk({
                    title: 'Priority and kind',
                    fields: [
                      { key: 'priority', kind: 'choice', label: 'Priority', value: t.priority, options: ['urgent', 'high', 'medium', 'low'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) },
                      { key: 'category', kind: 'choice', label: 'Kind', value: t.category, options: ['academic', 'technical', 'billing', 'payments', 'account', 'safety', 'other'].map((v) => ({ value: v, label: CAT_WORD[v] ?? v })) },
                    ],
                    confirm: 'Save',
                    run: async (v) => {
                      await send(url, { action: 'set', priority: v.priority, category: v.category });
                      toast.show('Saved.');
                      await load();
                    },
                  })
                }
              />
              {t.status === 'resolved' ? (
                <PillButton testID="t-reopen" label="Reopen" tone="soft" disabled={busy} onPress={() => void act({ action: 'reopen' }, 'Reopened.')} />
              ) : (
                <PillButton testID="t-resolve" label="Mark solved" tone="soft" disabled={busy} onPress={() => void act({ action: 'resolve' }, 'Marked as solved.')} />
              )}
            </View>
          </View>

          <Head title="Conversation" />
          <View style={{ gap: 10 }}>
            {t.events.map((e, i) =>
              e.type === 'msg' ? (
                <View key={i} style={[st.bubble, e.who === 'person' ? st.them : st.us]}>
                  <Text style={st.who}>{e.who === 'person' ? t.name : e.by || 'Eschool team'} · {dayTime(e.at)}</Text>
                  <Text style={st.text} selectable>{e.text}</Text>
                </View>
              ) : e.type === 'note' ? (
                <View key={i} style={[st.bubble, st.note]}>
                  <Text style={st.who}>Private note · {e.by} · {dayTime(e.at)}</Text>
                  <Text style={st.text} selectable>{e.text}</Text>
                </View>
              ) : (
                <Text key={i} style={st.event}>
                  {e.by ? `${e.by} ` : ''}{EVENT_WORD[e.kind] ?? e.kind}{e.text ? ` (${e.text})` : ''} · {dayTime(e.at)}
                </Text>
              ),
            )}
          </View>

          <View style={[st.compose, mode === 'note' && { backgroundColor: palette.butter }]}>
            <View style={st.modes}>
              {(['reply', 'note'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => {
                    tap('select');
                    setMode(m);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === m }}
                  style={[st.mode, mode === m && st.modeOn]}
                >
                  <Text style={[st.modeText, mode === m && { color: palette.ink }]}>{m === 'reply' ? `Reply to ${t.name.split(' ')[0]}` : 'Private note'}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              testID="t-text"
              value={text}
              onChangeText={setText}
              multiline
              maxLength={5000}
              placeholder={mode === 'note' ? 'Only admins see this. Write what you checked or what should happen next…' : `Write to ${t.name.split(' ')[0]}…`}
              placeholderTextColor={palette.inkFaint}
              style={st.input}
              accessibilityLabel={mode === 'note' ? 'Private note' : 'Reply'}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
              {busy ? <ActivityIndicator color={palette.blue} /> : null}
              {mode === 'note' ? (
                <PillButton testID="t-note" label="Save note" disabled={busy || !text.trim()} onPress={() => void act({ action: 'note', text: text.trim() }, 'Note saved.')} />
              ) : (
                <>
                  <PillButton testID="t-reply" label="Send reply" tone="soft" disabled={busy || !text.trim()} onPress={() => void act({ action: 'reply', text: text.trim(), resolve: false }, 'Reply sent.')} />
                  {t.status !== 'resolved' ? (
                    <PillButton testID="t-replyres" label="Send and solve" disabled={busy || !text.trim()} onPress={() => void act({ action: 'reply', text: text.trim(), resolve: true }, 'Reply sent and ticket solved.')} />
                  ) : null}
                </>
              )}
            </View>
          </View>

          {t.others.length ? (
            <>
              <Head title={`${t.name.split(' ')[0]}’s other tickets`} />
              <View style={a.card}>
                {t.others.map((o, i) => (
                  <Row key={o.id} first={i === 0} title={o.subject} meta={`#${o.id} · ${ago(o.created_at, now)}`} right={<Tag label={o.status === 'resolved' ? 'Solved' : 'Open'} tone={o.status === 'resolved' ? 'green' : 'amber'} />} onPress={() => router.push(`/admin/ticket/${o.id}` as never)} />
                ))}
              </View>
            </>
          ) : null}
        </>
      ) : null}
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {toast.element}
    </SettingsPage>
  );
}

const st = StyleSheet.create({
  subject: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: palette.ink },
  from: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bubble: { padding: 12, borderRadius: 16, maxWidth: '92%', gap: 4 },
  them: { backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', alignSelf: 'flex-start' },
  us: { backgroundColor: palette.blueSoft, alignSelf: 'flex-end' },
  note: { backgroundColor: palette.butter, alignSelf: 'stretch', maxWidth: '100%' },
  who: { fontFamily: font.textBold, fontSize: 12, color: palette.inkMuted },
  text: { fontFamily: font.textMedium, fontSize: 15, lineHeight: 22, color: palette.ink },
  event: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted, textAlign: 'center', paddingVertical: 2 },
  compose: { marginTop: 18, padding: 12, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', gap: 10 },
  modes: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: radii.pill, backgroundColor: 'rgba(31,42,68,0.05)' },
  mode: { flex: 1, height: 34, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  modeOn: { backgroundColor: palette.surface },
  modeText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkMuted },
  input: { minHeight: 96, maxHeight: 220, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.8)', fontFamily: font.textMedium, fontSize: 15, lineHeight: 21, color: palette.ink, textAlignVertical: 'top', borderWidth: 1, borderColor: palette.line },
});
