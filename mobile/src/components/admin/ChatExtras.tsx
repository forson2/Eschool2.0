import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { FormField, Sheet, styles as kit } from '@/components/settings/kit';
import { font, palette, radii } from '@/constants/theme';
import { ROLE_WORD, ago, appPath, day, errText, useAdminSend } from '@/lib/admin';
import { ADMIN_SIDEBAR } from '@/lib/pages';
import { useSession } from '@/lib/session';

type PersonInfo = {
  id: number; name: string; role: string; plan: string | null; plan_expires: string | null; joined: string; last_seen: string | null; online: boolean;
  messages: number; alerts: { href: string; level: string; text: string }[];
};
type Reply = { id: number; text: string };

/**
 * What the old admin Messages page showed beside a chat: who the person is (account type, plan, when they joined and
 * were last seen) and anything open about them (a support ticket, a report), each opening its admin screen.
 */
export function AdminPersonStrip({ id }: { id: number }) {
  const { api } = useSession();
  const [p, setP] = useState<PersonInfo | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    api.old<{ person: PersonInfo }>(`/api/admin/inbox/person/${id}`)
      .then((r) => {
        setP(r.person);
        setNow(Date.now());
      })
      .catch(() => {});
  }, [api, id]);
  if (!p) return null;
  return (
    <View style={st.strip}>
      <Pressable
        onPress={() => {
          tap('light');
          router.push(`/admin/person/${p.id}` as never);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Open ${p.name}'s file`}
        style={({ pressed }) => [st.who, pressed && { opacity: 0.8 }]}
      >
        <Text style={st.whoText} numberOfLines={1}>
          {ROLE_WORD[p.role] ?? p.role}
          {p.plan ? ` · ${p.plan === 'pro' ? 'Pro' : p.plan === 'basic' ? 'Basic' : 'Free'}${p.plan_expires ? ` until ${day(p.plan_expires)}` : ''}` : ''}
          {` · joined ${day(p.joined)} · ${p.online ? 'online now' : p.last_seen ? `seen ${ago(p.last_seen, now)}` : 'never seen'}`}
        </Text>
        <Text style={st.open}>Open file</Text>
      </Pressable>
      {p.alerts.map((x, i) => (
        <Pressable
          key={i}
          onPress={() => {
            tap('light');
            router.push(appPath(x.href, ADMIN_SIDEBAR) as never);
          }}
          accessibilityRole="button"
          style={({ pressed }) => [st.alert, x.level === 'bad' && { backgroundColor: palette.dangerSoft }, pressed && { opacity: 0.8 }]}
        >
          <Icon name="alert" size={14} color={x.level === 'bad' ? palette.danger : palette.blue} />
          <Text style={st.alertText} numberOfLines={2}>{x.text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The old admin Messages page's saved replies: tap one to put it in the message box; add or remove them. */
export function SavedReplies({ onPick }: { onPick: (text: string) => void }) {
  const { api } = useSession();
  const send = useAdminSend();
  const [list, setList] = useState<Reply[]>([]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.old<{ replies: Reply[] }>('/api/admin/inbox/replies').then((r) => setList(r.replies ?? [])).catch(() => {});
  }, [api]);
  const add = async () => {
    try {
      const r = await send<{ replies: Reply[] }>('/api/admin/inbox/replies', { text: draft.trim() });
      setList(r.replies ?? []);
      setDraft('');
      setErr(null);
    } catch (e) {
      setErr(errText(e, 'save the reply'));
    }
  };
  const remove = async (rid: number) => {
    try {
      await send(`/api/admin/inbox/replies/${rid}`, undefined, 'DELETE');
      setList((l) => l.filter((x) => x.id !== rid));
    } catch (e) {
      setErr(errText(e, 'remove the reply'));
    }
  };
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={st.replies}>
        {list.map((r) => (
          <Pressable
            key={r.id}
            onPress={() => {
              tap('select');
              onPick(r.text);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Use saved reply: ${r.text}`}
            style={({ pressed }) => [st.reply, pressed && { backgroundColor: palette.blueSoft }]}
          >
            <Text style={st.replyText} numberOfLines={1}>{r.text}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={({ pressed }) => [st.reply, st.manage, pressed && { opacity: 0.8 }]}>
          <Icon name="pen" size={13} color={palette.inkSoft} />
          <Text style={st.replyText}>Saved replies</Text>
        </Pressable>
      </ScrollView>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Saved replies">
        <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled">
          {list.map((r) => (
            <View key={r.id} style={st.savedRow}>
              <Text style={st.savedText}>{r.text}</Text>
              <Pressable onPress={() => void remove(r.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove this reply">
                <Icon name="trash" size={17} color={palette.danger} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
        <FormField label="New saved reply" value={draft} onChangeText={setDraft} multiline max={500} placeholder="Thanks for your message. We're looking into it." />
        {err ? <Text style={st.err}>{err}</Text> : null}
        <Pressable onPress={add} disabled={draft.trim().length < 3} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, { backgroundColor: palette.blue }, draft.trim().length < 3 && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}>
          <Text style={kit.sheetBtnText}>Save reply</Text>
        </Pressable>
      </Sheet>
    </>
  );
}

const st = StyleSheet.create({
  strip: { paddingHorizontal: 14, paddingVertical: 8, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.lineStrong, backgroundColor: palette.surface },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  whoText: { flex: 1, fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted },
  open: { fontFamily: font.textBold, fontSize: 12.5, color: palette.blue },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: palette.blueSoft },
  alertText: { flex: 1, fontFamily: font.textSemi, fontSize: 13, color: palette.ink },
  replies: { gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 220, height: 34, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line },
  manage: { backgroundColor: palette.surface },
  replyText: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.lineStrong },
  savedText: { flex: 1, fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  err: { fontFamily: font.textSemi, fontSize: 14, color: palette.danger, marginBottom: 8 },
});
