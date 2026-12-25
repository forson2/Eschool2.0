import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { tap } from '@/components/auth/Buttons';
import { Avatar } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { Group, PageState, SettingsPage, SmallButton, ToggleRow, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';
import type { ParentLink, PrivacyData } from '@/lib/settings';

const initials = (name: string) => name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase();

export default function ParentSettings() {
  const { api, user } = useSession();
  const load = useCallback(() => api.old<PrivacyData>('/api/privacy'), [api]);
  const q = useQueryLike(load);
  const toast = useToast();
  const { confirm, element: confirmSheet } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);

  /** Runs an action, says how it went, and reads the page again. */
  const act = async (id: string, run: () => Promise<unknown>, said: string) => {
    setBusy(id);
    try {
      await run();
      toast.show(said);
      await q.reload();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage title="Parents & guardians" refreshing={q.loading && !!q.data} onRefresh={q.reload}>
        {!q.data ? (
          <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
        ) : (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <Text style={[type.body, { fontSize: 15 }]}>
              A linked parent or guardian can follow how you’re doing. You decide what each one sees, and you can change it any time.
            </Text>

            {q.data.requests.length ? (
              <Group title="Waiting for your answer">
                {q.data.requests.map((r) => (
                  <View key={r.link_id} style={styles.request} testID="link-request">
                    <View style={styles.personRow}>
                      <Avatar url={r.avatar_url} initials={initials(r.name)} id={r.link_id} size={44} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.personName}>{r.name}</Text>
                        <Text style={styles.personMeta}>
                          Wants to link as your {(r.relationship ?? 'parent').toLowerCase()}{r.requested_on ? ` · asked ${r.requested_on}` : ''}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.small}>Only say yes if you know this person and they are your parent or guardian.</Text>
                    <View style={styles.actions}>
                      <SmallButton
                        title="Decline"
                        danger
                        busy={busy === `d${r.link_id}`}
                        onPress={() => act(`d${r.link_id}`, () => api.old(`/api/student/parent-requests/${r.link_id}/respond`, { method: 'POST', body: { action: 'decline' } }), 'Request declined')}
                      />
                      <SmallButton
                        title="Accept"
                        icon="check"
                        busy={busy === `a${r.link_id}`}
                        onPress={() => act(`a${r.link_id}`, () => api.old(`/api/student/parent-requests/${r.link_id}/respond`, { method: 'POST', body: { action: 'accept' } }), `${r.name} is now linked`)}
                      />
                    </View>
                  </View>
                ))}
              </Group>
            ) : null}

            {q.data.parents.map((p) => (
              <LinkedParent
                key={p.link_id}
                parent={p}
                busy={busy}
                onAnswer={(ok) =>
                  act(`p${p.link_id}`, () => api.old(`/api/student/parent-access/${p.link_id}`, { method: 'POST', body: { action: ok ? 'approve' : 'decline' } }), ok ? 'Allowed' : 'Not shared')
                }
                onSet={async (key, on) => {
                  try {
                    await api.old(`/api/student/parent-access/${p.link_id}`, { method: 'POST', body: { action: 'set', key, on } });
                    await q.reload();
                  } catch (e) {
                    toast.show(e instanceof Error ? e.message : 'That could not be saved.', true);
                  }
                }}
                onRemove={async () => {
                  const a = await confirm({
                    title: `Remove ${p.name}?`,
                    message: `${p.name} will no longer see your account, and will be told. They can ask to link again later.`,
                    confirm: 'Remove link',
                    danger: true,
                  });
                  if (a.ok) await act(`r${p.link_id}`, () => api.old(`/api/student/parent-links/${p.link_id}`, { method: 'DELETE' }), 'Link removed');
                }}
              />
            ))}

            <LinkCode email={user?.email ?? ''} />
          </Animated.View>
        )}
      </SettingsPage>
      {confirmSheet}
      {toast.element}
    </>
  );
}

function LinkedParent({ parent: p, busy, onAnswer, onSet, onRemove }: {
  parent: ParentLink;
  busy: string | null;
  onAnswer: (ok: boolean) => void;
  onSet: (key: string, on: boolean) => void;
  onRemove: () => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  return (
    <Group title={p.relationship ?? 'Parent'}>
      <View style={[styles.request, { paddingBottom: 14 }]}>
        <View style={styles.personRow}>
          <Avatar url={p.avatar_url} initials={initials(p.name)} id={p.link_id} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={styles.personName}>{p.name}</Text>
            <Text style={styles.personMeta}>Linked {p.linked_on ?? ''}</Text>
          </View>
          <View style={styles.linkedTag}>
            <Icon name="link" size={13} color={palette.teal} />
            <Text style={styles.linkedTagText}>Linked</Text>
          </View>
        </View>
        {p.pending.length ? (
          <Animated.View entering={FadeIn} style={styles.ask} testID="permission-request">
            <Text style={styles.askTitle}>{p.name.split(' ')[0]} asks to see</Text>
            <Text style={styles.askText}>{p.pending.map((x) => x.label).join(' · ')}</Text>
            <View style={styles.actions}>
              <SmallButton title="Not now" danger busy={false} onPress={() => onAnswer(false)} />
              <SmallButton title="Allow" icon="check" busy={busy === `p${p.link_id}`} onPress={() => onAnswer(true)} />
            </View>
          </Animated.View>
        ) : null}
      </View>
      {p.permissions.map((perm) => (
        <ToggleRow key={perm.key} title={perm.label} value={perm.allowed} onChange={(on) => onSet(perm.key, on)} />
      ))}
      {p.history.length ? (
        <Pressable
          onPress={() => {
            tap('light');
            setShowHistory((s) => !s);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: showHistory }}
          style={({ pressed }) => [styles.historyHead, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.historyHeadText}>Recent changes</Text>
          <View style={{ transform: [{ rotate: showHistory ? '90deg' : '0deg' }] }}>
            <Icon name="chevronRight" size={16} color={palette.inkMuted} />
          </View>
        </Pressable>
      ) : null}
      {showHistory
        ? p.history.map((h, i) => (
            <View key={i} style={styles.historyRow}>
              <View style={[styles.dot, { backgroundColor: h.by === 'student' ? palette.blue : palette.amber }]} />
              <Text style={styles.historyText}>{h.text}</Text>
              <Text style={styles.small}>{h.on}</Text>
            </View>
          ))
        : null}
      <Pressable onPress={onRemove} accessibilityRole="button" style={({ pressed }) => [styles.removeRow, pressed && { backgroundColor: palette.dangerSoft }]}>
        <Text style={styles.removeText}>Remove link</Text>
      </Pressable>
    </Group>
  );
}

/** A one-time code for a parent: big and easy to read out, with a live countdown. */
function LinkCode({ email }: { email: string }) {
  const { api } = useSession();
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    const tick = () => setLeft(Math.max(0, Math.round((code.expires - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [code]);

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.old<{ code: string; expires_at: string }>('/api/student/link-code', { method: 'POST' });
      const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(r.expires_at) ? r.expires_at : r.expires_at + 'Z';
      setCode({ code: r.code, expires: new Date(iso).getTime() });
      tap('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    if (!code) return;
    const message = `My Eschool email is ${email} and my link code is ${code.code}. It works for 15 minutes.`;
    if (Platform.OS === 'web') {
      await navigator.clipboard?.writeText(code.code).catch(() => {});
      return;
    }
    await Share.share({ message }).catch(() => {});
  };

  const live = code && left > 0;
  return (
    <Group title="Link a parent or guardian">
      <View style={styles.codeCard}>
        {live ? (
          <Animated.View entering={FadeIn.duration(250)} style={{ alignItems: 'center' }}>
            <Text style={styles.codeLabel}>Your code</Text>
            <Text style={styles.code} testID="link-code" accessibilityLabel={`Your code: ${code.code.split('').join(' ')}`} selectable>
              {code.code}
            </Text>
            <Text style={styles.codeTimer}>
              Works for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} more · one use only
            </Text>
            <View style={[styles.actions, { justifyContent: 'center', marginTop: 14 }]}>
              <SmallButton title={Platform.OS === 'web' ? 'Copy' : 'Share'} icon={Platform.OS === 'web' ? 'copy' : 'arrowRight'} onPress={share} />
              <SmallButton title="New code" icon="refresh" busy={busy} onPress={make} />
            </View>
          </Animated.View>
        ) : (
          <>
            <View style={styles.codeIcon}>
              <Icon name="key" size={24} color={palette.blue} />
            </View>
            <Text style={styles.codeHead}>{code ? 'That code has run out' : 'Give your parent a code'}</Text>
            <Text style={[styles.small, { textAlign: 'center', marginTop: 4 }]}>
              Your parent types your email and this code in their Eschool parent account. It works for 15 minutes and only once.
            </Text>
            {error ? <Text style={[styles.small, { color: palette.danger, marginTop: 8 }]}>{error}</Text> : null}
            <Pressable
              onPress={() => {
                tap('light');
                make();
              }}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [styles.codeBtn, pressed && { opacity: 0.88 }, busy && { opacity: 0.6 }]}
            >
              <Text style={styles.codeBtnText}>{busy ? 'Making your code…' : code ? 'Make a new code' : 'Make a code'}</Text>
            </Pressable>
          </>
        )}
      </View>
    </Group>
  );
}

const styles = StyleSheet.create({
  request: { padding: 16, gap: 12 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  personName: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  personMeta: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted, marginTop: 1 },
  small: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  actions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  linkedTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, height: 26, borderRadius: 13, backgroundColor: palette.tealSoft },
  linkedTagText: { fontFamily: font.textBold, fontSize: 12, color: palette.teal },
  ask: { backgroundColor: '#FDF4DF', borderRadius: 16, padding: 14, gap: 4 },
  askTitle: { fontFamily: font.textBold, fontSize: 14, color: '#7A4E0A' },
  askText: { fontFamily: font.textMedium, fontSize: 13.5, color: '#7A4E0A', marginBottom: 8 },
  historyHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  historyHeadText: { fontFamily: font.textSemi, fontSize: 14.5, color: palette.inkSoft },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 12 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  historyText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, color: palette.ink },
  removeRow: { alignItems: 'center', paddingVertical: 15 },
  removeText: { fontFamily: font.textBold, fontSize: 15, color: palette.danger },
  codeCard: { padding: 22, alignItems: 'center' },
  codeIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  codeHead: { fontFamily: font.display, fontSize: 21, color: palette.ink },
  codeLabel: { ...type.overline },
  code: { fontFamily: font.textHeavy, fontSize: 34, letterSpacing: 4, color: palette.blueInk, marginTop: 8, fontVariant: ['tabular-nums'] },
  codeTimer: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted, marginTop: 6, fontVariant: ['tabular-nums'] },
  codeBtn: { marginTop: 16, height: 50, alignSelf: 'stretch', borderRadius: radii.button, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  codeBtnText: { fontFamily: font.textBold, fontSize: 15.5, color: '#fff' },
});
