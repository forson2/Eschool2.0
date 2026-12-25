import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { IconBadge, PillButton, Surface } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { Kid, Tile } from '@/components/parent/parts';
import { SettingsPage } from '@/components/settings/kit';
import { font, palette, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { fgc } from '@/lib/appearance';

type Child = { id: number; name: string; grade?: string; relationship?: string; linked_since?: string; avatar_url?: string | null; permissions: Record<string, boolean> };
const SHARE: Record<string, string> = {
  grades: 'Grades & progress', schedule: 'Schedule', attendance: 'Attendance', resources: 'Resources', notifications: 'Activity updates', messages: 'Messages',
};

/** Family: the children linked to this account, what each shares, and what a linked parent can and can't do. */
export default function Family() {
  const { api } = useSession();
  const [kids, setKids] = useState<Child[] | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.old<{ children: Child[] }>('/api/parent/children').then((r) => { setKids(r.children ?? []); setError(null); }).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your children"));
    api.old<{ links: { status: string }[] }>('/api/parent/links').then((r) => setPending(r.links.filter((l) => l.status === 'pending').length)).catch(() => {});
  }, [api]);
  useFocusEffect(useCallback(() => load(), [load]));
  const link = pageByKey('parent-link')?.to ?? '/';
  const controls = pageByKey('parent-controls')?.to ?? '/';

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage title="Family">
        <Text style={styles.lead}>The children linked to your account and what each of them shares with you.</Text>
        <View style={styles.tiles}>
          <Tile value={String(kids?.length ?? '-')} label={kids?.length === 1 ? 'Linked child' : 'Linked children'} bg={palette.sky} />
          <Tile value={String(pending)} label="Waiting for a child to accept" bg={palette.butter} />
        </View>
        <View style={{ flexDirection: 'row', marginTop: 10 }}>
          <PillButton label="Link a child" onPress={() => router.push(link as never)} />
        </View>
        {!kids && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 24 }} /> : null}
        {error ? <Text style={[type.small, { color: palette.danger, marginTop: 12 }]}>{error}</Text> : null}
        {kids && !kids.length ? (
          <Surface style={styles.empty}>
            <IconBadge name="users" size={48} />
            <Text style={styles.emptyTitle}>No children linked yet</Text>
            <Text style={styles.emptyText}>Link your child&apos;s account to follow their progress, set goals and manage their learner settings.</Text>
          </Surface>
        ) : null}
        {(kids ?? []).map((c) => {
          const n = Object.keys(SHARE).filter((k) => c.permissions?.[k]).length;
          return (
            <Surface key={c.id} style={{ padding: 16, gap: 12, marginTop: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Kid c={c} size={46} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.name}>{c.name}</Text>
                  <Text style={type.small}>{[c.grade, c.relationship ? `You: ${c.relationship}` : '', c.linked_since ? `Linked ${c.linked_since}` : ''].filter(Boolean).join(' · ')}</Text>
                </View>
              </View>
              <Text style={styles.sub}>Shares {n} of {Object.keys(SHARE).length} with you</Text>
              <View style={styles.shares}>
                {Object.entries(SHARE).map(([k, l]) => {
                  const on = !!c.permissions?.[k];
                  return (
                    <View key={k} style={[styles.share, !on && { backgroundColor: palette.paper }]}>
                      <Icon name={on ? 'check' : 'x'} size={12} color={on ? '#1F8A6A' : palette.inkFaint} stroke={2.6} />
                      <Text style={[styles.shareText, !on && { color: palette.inkMuted }]}>{l}</Text>
                    </View>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <PillButton label="Progress" tone="soft" onPress={() => router.push(`/parent/progress?child=${c.id}` as never)} />
                <PillButton label="Manage learner" tone="quiet" onPress={() => router.push(controls as never)} />
                <PillButton label="Access & unlink" tone="quiet" onPress={() => router.navigate('/children')} />
              </View>
            </Surface>
          );
        })}
        <Surface style={{ padding: 16, gap: 10, marginTop: 18 }}>
          <Text style={styles.name}>What a linked parent can and can&apos;t do</Text>
          <Text style={type.small}>The same rules your child sees in their own Privacy settings.</Text>
          <Text style={[styles.sub, { color: fgc('#1F8A6A') }]}>You can</Text>
          {[
            'See what your child chose to share: grades and progress, schedule, attendance, resources and activity updates',
            'See who your child talks to, and read messages if they shared "Messages"',
            'Set screen time, quiet hours, contact rules and features on Manage learner',
            'Set goals and rewards, hire teachers and pay for subscriptions',
          ].map((t) => <Line key={t} ok text={t} />)}
          <Text style={[styles.sub, { color: palette.danger, marginTop: 4 }]}>You can&apos;t</Text>
          {[
            "See your child's password or sign in as them",
            'Change their profile, settings or privacy choices',
            'Message, follow, post or spend points as them',
            'Link to a child without the child agreeing first',
          ].map((t) => <Line key={t} text={t} />)}
        </Surface>
      </SettingsPage>
    </>
  );
}

function Line({ ok, text }: { ok?: boolean; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Icon name={ok ? 'check' : 'x'} size={15} color={ok ? palette.teal : palette.danger} stroke={2.4} />
      <Text style={[styles.body, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  tiles: { flexDirection: 'row', gap: 8, marginTop: 14 },
  name: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  sub: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase' },
  shares: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  share: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: palette.mint, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  shareText: { fontFamily: font.textBold, fontSize: 12, color: '#185E4A' },
  body: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  empty: { alignItems: 'center', gap: 10, padding: 22, marginTop: 14 },
  emptyTitle: { fontFamily: font.display, fontSize: 18, color: palette.ink },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
