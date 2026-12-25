import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AskSheet, Empty, Head, Loading, Problem, Row, SearchBox, Tag, s as a, type Ask } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { FormField, Pill, SettingsPage, useToast, styles as kit } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { ROLE_WORD, ago, num, useAdmin, useAdminSend, type Announcement } from '@/lib/admin';
import { useSession } from '@/lib/session';
import { fgc } from '@/lib/appearance';

type Data = {
  announcements: Announcement[]; pages: { label: string; path: string }[];
  sizes: Record<'all' | 'student' | 'teacher' | 'parent', number>; off: Record<'all' | 'student' | 'teacher' | 'parent', number>;
};
type Aud = 'all' | 'student' | 'teacher' | 'parent' | 'person';
type Who = { id: number; name: string; role: string };
const KINDS: { key: string; label: string; icon: IconName; color: string; bg: string }[] = [
  { key: 'news', label: 'News', icon: 'megaphone', color: palette.blue, bg: palette.blueSoft },
  { key: 'content', label: 'New content', icon: 'book', color: fgc('#C8602D'), bg: palette.peach },
  { key: 'reminder', label: 'Reminder', icon: 'bell', color: fgc('#17806B'), bg: palette.mint },
  { key: 'important', label: 'Important', icon: 'alert', color: palette.danger, bg: palette.dangerSoft },
  { key: 'warning', label: 'Warning', icon: 'shield', color: fgc('#B93A31'), bg: palette.dangerSoft },
];
const AUD: { key: Aud; label: string }[] = [
  { key: 'all', label: 'Everyone' }, { key: 'student', label: 'Learners' }, { key: 'teacher', label: 'Teachers' }, { key: 'parent', label: 'Parents' }, { key: 'person', label: 'One person' },
];

/**
 * Announcements (the old /admin-announcements): a notice in everyone's bell, or only learners', teachers' or
 * parents', or one person's (a warning only goes to one person), with a kind, a title, a message and an optional
 * button to an Eschool page; a preview; who it reaches. The ones sent, how many saw them, and withdrawing one.
 */
export default function Announcements() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  const { api } = useSession();
  const { data: d, error, load, refresh, refreshing, now } = useAdmin<Data>('/api/admin/announcements');
  const send = useAdminSend();
  const toast = useToast();
  const [aud, setAud] = useState<Aud>(to ? 'person' : 'all');
  const [person, setPerson] = useState<Who | null>(null);
  const [find, setFind] = useState('');
  const [found, setFound] = useState<Who[]>([]);
  const [kind, setKind] = useState('news');
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState('');
  const [link, setLink] = useState('');
  const [label, setLabel] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  // "Send notice" on a person's file opens this with them chosen
  useEffect(() => {
    if (!to) return;
    api.old<{ person: Who }>(`/api/admin/inbox/person/${to}`).then((r) => setPerson(r.person)).catch(() => {});
  }, [api, to]);
  useEffect(() => {
    if (find.trim().length < 2) return;
    const t = setTimeout(() => {
      api.old<{ people: Who[] }>(`/api/admin/inbox/find?q=${encodeURIComponent(find.trim())}`).then((r) => setFound(r.people ?? [])).catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(t);
  }, [api, find]);

  const reach = aud === 'person' ? (person ? 1 : 0) : d ? d.sizes[aud] - (d.off?.[aud] ?? 0) : 0;
  const k = KINDS.find((x) => x.key === kind) ?? KINDS[0];
  const ready = title.trim().length > 0 && msg.trim().length >= 10 && (aud !== 'person' || !!person) && (!link || label.trim().length > 0);

  const review = () => {
    if (!ready) {
      setFormErr(aud === 'person' && !person ? 'Choose the person to send it to.' : msg.trim().length < 10 ? 'Add a title and a message of at least 10 characters.' : link && !label.trim() ? 'Write the button text.' : 'Add a title.');
      return;
    }
    setFormErr(null);
    setAsk({
      title: aud === 'person' ? `Send to ${person?.name}?` : `Send to ${num(reach)} ${AUD.find((x) => x.key === aud)?.label.toLowerCase()}?`,
      message: 'It appears in their notification bell straight away. You can withdraw it later.',
      confirm: 'Send it',
      run: async () => {
        await send('/api/admin/announcements', {
          audience: aud, kind, title: title.trim(), message: msg.trim(), link: link || null, link_label: link ? label.trim() : null, user_id: aud === 'person' ? person?.id : undefined,
        });
        toast.show('Announcement sent.');
        setTitle('');
        setMsg('');
        setLink('');
        setLabel('');
        await load();
      },
    });
  };

  return (
    <SettingsPage title="Announcements" refreshing={refreshing} onRefresh={refresh}>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        <>
          <View style={[a.card, { padding: 16 }]}>
            <Text style={kit.fieldLabel}>Send to</Text>
            <View style={st.pills}>
              {AUD.map((x) => (
                <Pill key={x.key} label={x.key === 'person' ? x.label : `${x.label} · ${num(d.sizes[x.key as Exclude<Aud, 'person'>] ?? 0)}`} selected={aud === x.key} onPress={() => { setAud(x.key); if (x.key !== 'person' && kind === 'warning') setKind('news'); }} />
              ))}
            </View>
            {aud === 'person' ? (
              <View style={{ marginTop: 12, gap: 8 }}>
                {person ? (
                  <View style={st.chosen}>
                    <Text style={st.chosenText}>{person.name} · {ROLE_WORD[person.role] ?? person.role}</Text>
                    <Pressable onPress={() => setPerson(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Choose someone else">
                      <Icon name="x" size={16} color={palette.inkMuted} />
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <SearchBox value={find} onChange={setFind} placeholder="Search a name or email" testID="ann-find" />
                    {find.trim().length >= 2
                      ? found.slice(0, 6).map((p) => (
                          <Row key={p.id} first avatar={{ name: p.name, id: p.id }} title={p.name} meta={ROLE_WORD[p.role] ?? p.role} onPress={() => { setPerson(p); setFind(''); }} />
                        ))
                      : null}
                  </>
                )}
              </View>
            ) : null}
            <Text style={st.reach}>{aud === 'person' ? (person ? 'Reaches 1 person.' : 'Choose the person.') : `Reaches ${num(reach)} ${reach === 1 ? 'person' : 'people'}${d.off?.[aud] ? ` (${num(d.off[aud])} turned announcements off)` : ''}.`}</Text>

            <Text style={[kit.fieldLabel, { marginTop: 16 }]}>Kind</Text>
            <View style={st.pills}>
              {KINDS.filter((x) => x.key !== 'warning' || aud === 'person').map((x) => (
                <Pill key={x.key} label={x.label} selected={kind === x.key} onPress={() => setKind(x.key)} />
              ))}
            </View>
            <View style={{ height: 14 }} />
            <FormField testID="ann-title" label="Title" value={title} onChangeText={setTitle} max={100} placeholder="e.g. New Grade 10 Chemistry course is live" />
            <FormField testID="ann-msg" label="Message" value={msg} onChangeText={setMsg} max={500} multiline placeholder="Keep it short and clear. Say what changed and what people should do." />
            <Text style={kit.fieldLabel}>Button (optional)</Text>
            <View style={st.pills}>
              <Pill label="No button" selected={!link} onPress={() => setLink('')} />
              {d.pages.map((p) => (
                <Pill key={p.path} label={p.label} selected={link === p.path} onPress={() => { setLink(p.path); if (!label) setLabel(`Open ${p.label}`); }} />
              ))}
            </View>
            {link ? <View style={{ marginTop: 12 }}><FormField label="Button text" value={label} onChangeText={setLabel} max={30} placeholder="e.g. Start the course" /></View> : null}

            <Text style={[kit.fieldLabel, { marginTop: 10 }]}>Preview</Text>
            <View style={st.preview}>
              <View style={[st.bell, { backgroundColor: k.bg }]}><Icon name={k.icon} size={18} color={k.color} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.pTitle}>{title || 'Your title'}</Text>
                <Text style={st.pMsg}>{msg || 'Your message shows here, in their notification bell.'}</Text>
                {link ? <Text style={st.pLink}>{label || 'Open'}</Text> : null}
              </View>
            </View>
            {formErr ? <Text style={a.err}>{formErr}</Text> : null}
            <View style={{ alignItems: 'flex-end', marginTop: 14 }}>
              <PillButton testID="ann-send" label="Review and send" onPress={review} />
            </View>
          </View>

          <Head title="Sent" />
          <View style={a.card}>
            {d.announcements.length ? (
              d.announcements.map((x, i) => (
                <View key={x.id} style={[{ padding: 14, gap: 6 }, i > 0 && a.rule]} testID={`ann-${x.id}`}>
                  <View style={st.between}>
                    <Text style={[a.rowTitle, { flex: 1 }, x.withdrawn_at ? { color: palette.inkFaint, textDecorationLine: 'line-through' } : null]}>{x.title}</Text>
                    <Tag label={x.withdrawn_at ? 'Withdrawn' : KINDS.find((k2) => k2.key === x.kind)?.label ?? x.kind} tone={x.withdrawn_at ? 'grey' : x.kind === 'important' || x.kind === 'warning' ? 'red' : 'blue'} />
                  </View>
                  <Text style={a.body} numberOfLines={3}>{x.message}</Text>
                  <Text style={a.muted}>
                    {x.target_name ?? x.audience_label} · {num(x.recipients)} reached · {num(x.seen)} seen · {x.by} · {ago(x.created_at, now)}
                  </Text>
                  {!x.withdrawn_at ? (
                    <View style={{ alignItems: 'flex-start' }}>
                      <PillButton
                        label="Withdraw"
                        tone="danger"
                        onPress={() =>
                          setAsk({
                            title: `Withdraw “${x.title}”?`,
                            message: 'It is removed from everyone’s notification bell.',
                            confirm: 'Withdraw',
                            danger: true,
                            run: async () => {
                              await send(`/api/admin/announcements/${x.id}`, undefined, 'DELETE');
                              toast.show('Withdrawn.');
                              await load();
                            },
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ))
            ) : (
              <Empty icon="megaphone" text="No announcements sent yet." />
            )}
          </View>
        </>
      ) : null}
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {toast.element}
    </SettingsPage>
  );
}

const st = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, backgroundColor: palette.blueSoft },
  chosenText: { flex: 1, fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  reach: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkMuted, marginTop: 10 },
  preview: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, backgroundColor: palette.paper, marginTop: 6 },
  bell: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  pMsg: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  pLink: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue, marginTop: 4 },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
