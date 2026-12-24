import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { Avatar, PillButton } from '@/components/home/parts';
import { font, palette } from '@/constants/theme';
import { friendButton, type Person, type Relationship } from '@/lib/learner';
import { useSession } from '@/lib/session';

/**
 * A learner with the friend button, which works like the old dashboard's: Add friend -> Requested (tap again to
 * cancel), Accept for a request you received, and Friends (tap once to ask, again within 3 seconds to remove).
 * Give it key={`${id}-${state}`} so fresh data from the server replaces its own copy.
 */
export function PersonRow({ person, onChanged }: { person: Person; onChanged?: () => void }) {
  const { api } = useSession();
  const [p, setP] = useState(person);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const button = friendButton(p.state);

  async function press() {
    if (p.state === 'friends' && !confirm) {
      setConfirm(true);
      timer.current = setTimeout(() => setConfirm(false), 3000);
      return;
    }
    setConfirm(false);
    setBusy(true);
    setError(null);
    try {
      const d =
        p.state === 'received'
          ? await api.old<{ success: boolean; relationship: Relationship; message?: string }>(`/api/friend-requests/${p.request_id}/respond`, {
              method: 'POST',
              body: { action: 'accept' },
            })
          : await api.old<{ success: boolean; relationship: Relationship; message?: string }>(`/api/users/${p.id}/friend`, {
              method: p.state === 'none' ? 'POST' : 'DELETE',
            });
      if (!d.success) throw new ApiError(400, d.message || 'Something went wrong. Please try again.');
      const rel = d.relationship || ({} as Relationship);
      setP((x) => ({ ...x, state: rel.state, following: rel.following, request_id: rel.request_id, followers_count: rel.friends_count ?? x.followers_count }));
      tap('success');
      onChanged?.();
    } catch (e) {
      tap('error');
      setError(e instanceof ApiError ? e.message : 'Couldn’t update. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const n = Number(p.followers_count) || 0;
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => router.push({ pathname: '/profile/[id]', params: { id: String(p.id) } })}
        accessibilityRole="link"
        accessibilityLabel={`${p.name}'s profile`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}
      >
      <Avatar url={p.avatar_url} initials={p.initials} id={p.id} size={46} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>
          {p.name}
        </Text>
        {error ? (
          <Text style={[styles.meta, { color: palette.danger }]} numberOfLines={2}>
            {error}
          </Text>
        ) : (
          <Text style={styles.meta} numberOfLines={1}>
            Learner · {n} friend{n === 1 ? '' : 's'}
            {p.state === 'received' ? <Text style={styles.wants}> · Wants to be friends</Text> : null}
          </Text>
        )}
      </View>
      </Pressable>
      {button ? (
        <PillButton
          label={confirm ? 'Remove friend?' : button.label}
          tone={confirm ? 'danger' : button.kind === 'add' || button.kind === 'accept' ? 'blue' : button.kind === 'requested' ? 'quiet' : 'soft'}
          disabled={busy}
          onPress={press}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  name: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted, marginTop: 2 },
  wants: { color: palette.teal, fontFamily: font.textSemi },
});
