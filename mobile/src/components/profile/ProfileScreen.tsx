import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SvgUri } from 'react-native-svg';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { Avatar, Bar, PillButton, SectionTitle, Surface, timeAgo } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { Sheet, useConfirm, useToast } from '@/components/settings/kit';
import { MenuButton } from '@/components/shell/MenuDrawer';
import { font, palette, radii, statusBar, type, isDark } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import {
  classStatus, ordinal, privateWords,
  type Achievement, type CareerData, type Friends, type FriendPerson, type LbEntry, type LearnerData, type LiveClass, type Page,
  type Preview, type ProfileCtx, type Ratings,
} from '@/lib/profile';
import { useSession } from '@/lib/session';
import { useFabRoom } from '@/components/shell/Notes';
import { fgc } from '@/lib/appearance';

type LTab = 'overview' | 'career' | 'badges' | 'leaders';
type TTab = 'uploads' | 'live' | 'ratings';
const L_TABS: [LTab, string][] = [['overview', 'Progress'], ['career', 'Career'], ['badges', 'Achievements'], ['leaders', 'Leaderboard']];
const T_TABS: [TTab, string][] = [['uploads', 'Uploads'], ['live', 'Live classes'], ['ratings', 'Ratings']];
const REPORT_WHY = ['Unkind or bullying', 'Made me feel unsafe or uncomfortable', 'Asked for personal details, photos or to meet', 'Fake or rude profile'];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const messageOf = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/**
 * A profile (the old /profile and /profile/<id>), with the same parts as the old page in the same order: the badge
 * picture, name, counts, friend button, Message and the ⋯ menu (Block, Report); bio (with editing on your own);
 * then Progress, Career, Achievements and Leaderboard for a learner, or Uploads, Live classes and Ratings for a teacher.
 * The friends sheet holds requests, friends, sent requests and teachers. A profile someone keeps private, a learner
 * who only shows a preview, and a parent (who has no profile) get the old pages' cards.
 */
export function ProfileScreen({ id, tab }: { id?: number; tab?: boolean }) {
  const fabRoom = useFabRoom();
  const { api, user } = useSession();
  const own = !id || id === user?.id;
  const path = own ? '/profile' : `/profile/${id}`;
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const load = useCallback(
    () =>
      api
        .pageAndTemplate<unknown>(path)
        .then((p) => { setPage(p as Page); setError(null); })
        .catch((e) => setError(messageOf(e, 'Couldn’t load this profile. Pull down to try again.'))),
    [api, path],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const ctx = page && (page.template === 'Learner/profile.html' || page.template === 'Teacher/teacher-profile.html') ? page.context : null;

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader
        title={tab ? 'Profile' : own ? 'My profile' : 'Profile'}
        back={!tab}
        left={tab ? <MenuButton testID="profile-open-menu" /> : undefined}
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 + fabRoom }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={palette.blue} />}
      >
        {!page && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={() => void load()} />
          </View>
        ) : null}
        {page?.template === 'Profile/parent' ? (
          <NoteCard icon="family" title={`${page.context.name} is a parent`} text="Parents don't have a profile on Eschool. You can still message them from Messages." />
        ) : null}
        {page?.template === 'Profile/private' ? <PrivateCard p={page.context} /> : null}
        {page?.template === 'Profile/preview' ? <PreviewCard p={page.context} onToast={toast.show} /> : null}
        {ctx ? <Full ctx={ctx} onReload={load} toast={toast} /> : null}
      </ScrollView>
      {toast.element}
    </View>
  );
}

// ---------------------------------------------------------------- the old notes (parent, private, preview)

function NoteCard({ icon, title, text, tag, children }: { icon: IconName; title: string; text: string; tag?: string; children?: React.ReactNode }) {
  return (
    <Animated.View entering={FadeIn.duration(200)}>
      <Surface style={styles.note}>
        <View style={styles.noteIcon}><Icon name={icon} size={30} color={palette.blue} /></View>
        <Text style={styles.noteTitle} accessibilityRole="header">{title}</Text>
        {tag ? <Text style={[styles.pill, { backgroundColor: palette.mint, color: fgc('#1F8A6A'), alignSelf: 'center' }]}>{tag}</Text> : null}
        <Text style={[styles.body, { textAlign: 'center' }]}>{text}</Text>
        {children}
        <PillButton label="Go back" tone="quiet" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Surface>
    </Animated.View>
  );
}

function PrivateCard({ p }: { p: Extract<Page, { template: 'Profile/private' }>['context'] }) {
  const w = privateWords(p);
  return <NoteCard icon="lock" title={w.title} text={w.text} tag={w.friends ? 'You’re friends' : undefined} />;
}

function PreviewCard({ p, onToast }: { p: Preview; onToast: (t: string, bad?: boolean) => void }) {
  const { api } = useSession();
  const [state, setState] = useState(p.state);
  const [busy, setBusy] = useState(false);
  const text = p.vis === 'friends'
    ? `${p.first} only shares their full profile with friends. Add ${p.first} as a friend, and once they accept you'll see their progress, career and achievements.`
    : `${p.first} only shares their full profile with teachers and parents. You can still add ${p.first} as a friend to message each other and learn together.`;
  const label = state === 'friends' ? 'Friends' : state === 'sent' ? 'Request sent' : state === 'received' ? 'Accept friend request' : 'Add friend';
  const add = async () => {
    setBusy(true);
    try {
      const d = await api.old<{ message?: string; relationship?: { state: string } }>(`/api/users/${p.uid}/follow`, { method: 'POST' });
      setState(d.relationship?.state ?? 'sent');
      onToast(d.message || 'Done.');
    } catch (e) {
      onToast(messageOf(e, 'Something went wrong. Try again.'), true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Animated.View entering={FadeIn.duration(200)}>
      <Surface style={styles.note}>
        {p.badge ? <View style={styles.previewPic}><SvgUri uri={API_URL + p.badge} width="100%" height="100%" /></View> : null}
        <Text style={styles.noteTitle} accessibilityRole="header">{p.name}</Text>
        <View style={[styles.pills, { justifyContent: 'center' }]}>
          <Text style={[styles.pill, { backgroundColor: palette.blueSoft, color: palette.blueInk }]}>Learner · Level {p.level}</Text>
          {p.career ? <Text style={[styles.pill, { backgroundColor: palette.peach, color: fgc('#C8602D') }]}>Future {p.career.name.toLowerCase()}</Text> : null}
        </View>
        <Text style={[styles.body, { textAlign: 'center' }]}>{text}</Text>
        <PillButton label={label} onPress={add} disabled={busy || state === 'sent' || state === 'friends'} testID="preview-add" />
        <PillButton label="Go back" tone="quiet" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Surface>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- the full profile

type Toast = { show: (t: string, bad?: boolean) => void };

function Full({ ctx, onReload, toast }: { ctx: ProfileCtx; onReload: () => Promise<void>; toast: Toast }) {
  const { api } = useSession();
  const uid = ctx.profile_user_id;
  const learner = (ctx.profile_role || 'student') === 'student';
  const hidden = ctx.hidden_parts || [];
  const name = `${ctx.firstname ?? ''} ${ctx.lastname ?? ''}`.trim() || ctx.username;
  const [ltab, setLtab] = useState<LTab>('overview');
  const [ttab, setTtab] = useState<TTab>('uploads');
  const [ld, setLd] = useState<LearnerData | null>(null);
  const [friendsOpen, setFriendsOpen] = useState<null | 'friends' | 'requests' | 'teachers'>(null);
  const [counts, setCounts] = useState({ friends: ctx.friends_count, teachers: ctx.teachers_count, requests: ctx.friend_requests_count, learners: ctx.learners_count });

  useEffect(() => {
    if (!learner) return;
    api.old<LearnerData>(`/api/users/${uid}/learner-profile`).then(setLd).catch(() => setLd(null));
  }, [api, uid, learner]);

  return (
    <Animated.View entering={FadeIn.duration(200)}>
      {/* the navy hero: your badge picture big, its name, and your name */}
      <View style={styles.hero}>
        <View style={styles.heroMark} pointerEvents="none" />
        <View style={{ alignItems: 'center', gap: 4 }}>
          {learner ? (
            <View style={styles.dp} accessibilityLabel={ctx.dp?.badge ? `Profile picture: the ${ctx.dp.badge.title} badge` : 'No badge yet'}>
              <SvgUri uri={`${API_URL}/badge-dp/${uid}.svg?v=${ctx.dp?.badge?.key ?? 'starter'}&d=16`} width="100%" height="100%" />
            </View>
          ) : (
            <Avatar url={ctx.avatar_url} initials={(ctx.firstname?.[0] ?? ctx.username?.[0] ?? '?').toUpperCase()} id={uid} size={96} />
          )}
          {learner && ctx.dp?.badge ? (
            <Text style={styles.heroBadge}>
              {ctx.dp.badge.title} · {ctx.dp.badge.tier_label}
            </Text>
          ) : null}
          <Text style={styles.name} numberOfLines={2} testID="profile-name">{name}</Text>
          {ctx.is_own_profile && learner ? <Text style={styles.heroNote}>Your newest Legendary badge is always your picture</Text> : null}
        </View>
      </View>

      <View style={styles.head}>
        {ctx.is_own_profile ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <PillButton label="Edit profile" onPress={() => router.push('/settings/profile')} />
            </View>
            <View style={{ flex: 1 }}>
              <PillButton label="Settings" tone="soft" onPress={() => router.push('/settings')} />
            </View>
          </View>
        ) : null}

        <View style={styles.counts}>
          {learner ? (
            !hidden.includes('achievements') ? <Text style={styles.countText}><Text style={styles.countNum}>{ld ? (ld.unlocked_count ?? ld.achievements?.filter((a) => a.unlocked).length ?? 0) : '–'}</Text> achievements</Text> : null
          ) : (
            <Text style={styles.countText}><Text style={styles.countNum}>{ctx.posts_count || 0}</Text> posts</Text>
          )}
          {!hidden.includes('follows') && learner ? (
            <Pressable onPress={() => setFriendsOpen('friends')} accessibilityRole="button" hitSlop={6} testID="friends-count">
              <Text style={styles.countText}><Text style={styles.countNum}>{counts.friends}</Text> friend{counts.friends === 1 ? '' : 's'}</Text>
            </Pressable>
          ) : null}
          {!hidden.includes('follows') && learner && ctx.is_own_profile ? (
            <Pressable onPress={() => setFriendsOpen('teachers')} accessibilityRole="button" hitSlop={6}>
              <Text style={styles.countText}><Text style={styles.countNum}>{counts.teachers}</Text> teacher{counts.teachers === 1 ? '' : 's'}</Text>
            </Pressable>
          ) : null}
          {!hidden.includes('follows') && ctx.profile_role === 'teacher' ? (
            <Text style={styles.countText}><Text style={styles.countNum}>{counts.learners}</Text> following this teacher</Text>
          ) : null}
        </View>

        {ctx.is_own_profile && counts.requests > 0 ? (
          <Pressable onPress={() => setFriendsOpen('requests')} accessibilityRole="button" style={({ pressed }) => [styles.banner, pressed && { opacity: 0.85 }]} testID="requests-banner">
            <View style={styles.bannerIcon}>
              <Icon name="userPlus" size={20} color={palette.blue} stroke={2} />
            </View>
            <Text style={[styles.label, { flex: 1 }]}>{plural(counts.requests, 'friend request')} waiting for you</Text>
            <View style={styles.review}>
              <Text style={styles.reviewText}>Review</Text>
            </View>
          </Pressable>
        ) : null}

        <View style={styles.pills}>
          <Text style={[styles.pill, learner ? { backgroundColor: palette.blueSoft, color: palette.blueInk } : { backgroundColor: palette.mint, color: fgc('#1F8A6A') }]}>{learner ? 'Learner' : 'Teacher'}</Text>
        </View>

        <Bio ctx={ctx} toast={toast} />

        {ctx.is_own_profile ? null : (
          <Actions ctx={ctx} toast={toast} onCounts={(f, l) => setCounts((c) => ({ ...c, friends: f ?? c.friends, learners: l ?? c.learners }))} />
        )}
      </View>

      {learner ? (
        <>
          <Tabs tabs={L_TABS} on={ltab} onPick={setLtab} />
          <Animated.View key={ltab} entering={FadeIn.duration(180)}>
            {ltab === 'overview' ? <ProgressTab d={ld} own={ctx.is_own_profile} onSeeAll={() => setLtab('badges')} /> : null}
            {ltab === 'career' ? <CareerTab uid={uid} first={ctx.firstname || 'This learner'} /> : null}
            {ltab === 'badges' ? <BadgesTab d={ld} /> : null}
            {ltab === 'leaders' ? <LeadersTab uid={uid} /> : null}
          </Animated.View>
        </>
      ) : (
        <>
          <Tabs tabs={T_TABS} on={ttab} onPick={setTtab} />
          <Animated.View key={ttab} entering={FadeIn.duration(180)}>
            {ttab === 'uploads' ? <UploadsTab uid={uid} /> : null}
            {ttab === 'live' ? <LiveTab uid={uid} own={ctx.is_own_profile} /> : null}
            {ttab === 'ratings' ? <RatingsTab uid={uid} own={ctx.is_own_profile} toast={toast} /> : null}
          </Animated.View>
        </>
      )}

      <FriendsSheet
        open={friendsOpen}
        uid={uid}
        first={ctx.firstname || name}
        onClose={() => setFriendsOpen(null)}
        onChanged={(f) => {
          setCounts((c) => ({ ...c, friends: f.friends.length, teachers: f.teachers.length, requests: f.incoming.length }));
          if (!f.incoming.length && friendsOpen === 'requests') void onReload();
        }}
      />
    </Animated.View>
  );
}

function Tabs<T extends string>({ tabs, on, onPick }: { tabs: [T, string][]; on: T; onPick: (t: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
      {tabs.map(([k, l]) => (
        <Pressable key={k} testID={`ptab-${k}`} onPress={() => { tap('select'); onPick(k); }} accessibilityRole="tab" accessibilityState={{ selected: on === k }} style={[styles.tab, on === k && styles.tabOn]}>
          <Text style={[styles.tabText, on === k && { color: fgc('#fff') }]}>{l}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

// ---------------------------------------------------------------- bio (your own: add or edit, POST /api/profile/details)

function Bio({ ctx, toast }: { ctx: ProfileCtx; toast: Toast }) {
  const { api } = useSession();
  const [bio, setBio] = useState(ctx.bio || '');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(bio);
  const [busy, setBusy] = useState(false);
  if (!ctx.is_own_profile) return bio ? <Text style={styles.body}>{bio}</Text> : null;
  const save = async () => {
    setBusy(true);
    try {
      await api.old('/api/profile/details', { method: 'POST', body: { bio: draft.trim() } });
      setBio(draft.trim());
      setEditing(false);
      toast.show('Bio saved');
    } catch (e) {
      toast.show(messageOf(e, 'Couldn’t save your bio.'), true);
    } finally {
      setBusy(false);
    }
  };
  if (editing) {
    return (
      <View style={{ gap: 8 }}>
        <TextInput
          value={draft}
          onChangeText={(t) => setDraft(t.slice(0, 300))}
          multiline
          maxLength={300}
          placeholder="e.g. Grade 8 · I love maths and science · Dream: engineer"
          placeholderTextColor={palette.inkFaint}
          style={styles.input}
          accessibilityLabel="Your bio"
          testID="bio-input"
          autoFocus
        />
        <Text style={[styles.meta, { fontSize: 12 }]}>Everyone who can open your profile can read this. Don&apos;t write your phone number, address or social media names.</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Text style={[styles.meta, { flex: 1 }]}>{draft.length} / 300</Text>
          <PillButton label="Cancel" tone="quiet" onPress={() => { setDraft(bio); setEditing(false); }} />
          <PillButton label="Save bio" onPress={save} disabled={busy} testID="bio-save" />
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: 4 }}>
      <Text style={[styles.body, !bio && { fontStyle: 'italic', color: palette.inkMuted }]} testID="bio-text">{bio || 'No bio yet. Tell people a little about you.'}</Text>
      <Pressable onPress={() => { setDraft(bio); setEditing(true); }} accessibilityRole="button" hitSlop={8} testID="bio-edit">
        <Text style={styles.link}>{bio ? 'Edit bio' : 'Add a bio'}</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- friend / follow button, Message, Block, Report

function Actions({ ctx, toast, onCounts }: { ctx: ProfileCtx; toast: Toast; onCounts: (friends?: number, learners?: number) => void }) {
  const { api } = useSession();
  const uid = ctx.profile_user_id;
  const [state, setState] = useState(ctx.rel_state || 'none');
  const [reqId, setReqId] = useState(ctx.rel_request_id);
  const [following, setFollowing] = useState(ctx.is_following);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [more, setMore] = useState(false);
  const [report, setReport] = useState(false);
  const { confirm, element } = useConfirm();

  useEffect(() => {
    api.old<{ blocked?: boolean }>(`/messages/user/${uid}`).then((d) => setBlocked(!!d.blocked)).catch(() => {});
  }, [api, uid]);

  type Rel = { state: string; request_id: number | null; following: boolean; friends_count?: number; learners_count?: number };
  const act = async (what: 'add' | 'follow' | 'cancel' | 'remove' | 'unfollow' | 'accept' | 'decline') => {
    if (what === 'remove') {
      const ok = (await confirm({ title: `Remove ${ctx.firstname} from friends?`, confirm: 'Remove', danger: true })).ok;
      if (!ok) return;
    }
    setBusy(true);
    try {
      const d = what === 'accept' || what === 'decline'
        ? await api.old<{ message?: string; relationship?: Rel }>(`/api/friend-requests/${reqId}/respond`, { method: 'POST', body: { action: what } })
        : await api.old<{ message?: string; relationship?: Rel }>(`/api/users/${uid}/follow`, { method: what === 'add' || what === 'follow' ? 'POST' : 'DELETE' });
      const r = d.relationship;
      if (r) {
        setState(r.state);
        setReqId(r.request_id);
        setFollowing(!!r.following);
        onCounts(r.friends_count, r.learners_count);
      }
      toast.show(d.message || 'Done.');
    } catch (e) {
      const st = e instanceof ApiError ? (e.body as { state?: string } | null)?.state : undefined;
      if (st) setState(st);
      toast.show(messageOf(e, 'Something went wrong. Try again.'), true);
    } finally {
      setBusy(false);
    }
  };

  const block = async () => {
    setMore(false);
    try {
      const d = await api.old<{ message?: string; blocked?: boolean }>(`/messages/block/${uid}`, { method: blocked ? 'DELETE' : 'POST' });
      setBlocked(d.blocked ?? !blocked);
      toast.show(d.message || (blocked ? 'Unblocked.' : 'Blocked.'));
    } catch (e) {
      toast.show(messageOf(e, 'Couldn’t do that right now.'), true);
    }
  };

  let rel: React.ReactNode = null;
  if (state === 'teacher') {
    rel = following
      ? <PillButton label="Following" tone="quiet" onPress={() => act('unfollow')} disabled={busy} testID="rel-unfollow" />
      : <PillButton label="Follow teacher" onPress={() => act('follow')} disabled={busy} testID="rel-follow" />;
  } else if (state === 'none') {
    rel = <PillButton label="Add friend" onPress={() => act('add')} disabled={busy} testID="rel-add" />;
  } else if (state === 'sent') {
    rel = (
      <>
        <Text style={[styles.pill, { backgroundColor: palette.butter, color: fgc('#9A6A10') }]} testID="rel-sent">Request sent</Text>
        <PillButton label="Cancel request" tone="quiet" onPress={() => act('cancel')} disabled={busy} />
      </>
    );
  } else if (state === 'received') {
    rel = (
      <>
        <PillButton label="Accept friend request" onPress={() => act('accept')} disabled={busy} testID="rel-accept" />
        <PillButton label="Decline" tone="quiet" onPress={() => act('decline')} disabled={busy} />
      </>
    );
  } else if (state === 'friends') {
    rel = <PillButton label="Friends" tone="soft" onPress={() => act('remove')} disabled={busy} testID="rel-friends" />;
  }

  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {rel}
        {state !== 'parent' ? (
          <PillButton label="Message" tone="quiet" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(uid) } })} testID="profile-message" />
        ) : null}
        <Pressable onPress={() => setMore(true)} accessibilityRole="button" accessibilityLabel="More options" hitSlop={6} style={({ pressed }) => [styles.more, pressed && { backgroundColor: palette.blueSoft }]} testID="profile-more">
          <Text style={styles.moreDots}>···</Text>
        </Pressable>
      </View>
      <Sheet visible={more} onClose={() => setMore(false)} title={`${ctx.firstname || 'This person'}`}>
        <View style={{ gap: 10 }}>
          <PillButton label={blocked ? 'Unblock' : 'Block'} tone="quiet" onPress={block} testID="profile-block" />
          <PillButton label="Report" tone="danger" onPress={() => { setMore(false); setReport(true); }} testID="profile-report" />
        </View>
      </Sheet>
      <ReportSheet open={report} uid={uid} first={ctx.firstname || ctx.username} onClose={() => setReport(false)} onDone={(m, b) => { setReport(false); if (b) setBlocked(true); toast.show(m); }} />
      {element}
    </>
  );
}

function ReportSheet({ open, uid, first, onClose, onDone }: { open: boolean; uid: number; first: string; onClose: () => void; onDone: (msg: string, blocked: boolean) => void }) {
  const { api } = useSession();
  const [why, setWhy] = useState<string | null>(null);
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!why) { setErr('Please choose a reason.'); return; }
    setBusy(true);
    setErr(null);
    try {
      const d = await api.old<{ message?: string }>(`/messages/report/${uid}`, { method: 'POST', body: { reason: `From their profile: ${why}`, block: alsoBlock } });
      onDone(d.message || 'Thanks. Eschool staff will check it.', alsoBlock);
      setWhy(null);
    } catch (e) {
      setErr(messageOf(e, 'Couldn’t send the report.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={open} onClose={onClose} title={`Report ${first}`}>
      <Text style={[styles.meta, { marginBottom: 10 }]}>Eschool staff will check it.</Text>
      <View style={{ gap: 8 }}>
        {REPORT_WHY.map((w) => (
          <Pressable key={w} onPress={() => setWhy(w)} accessibilityRole="radio" accessibilityState={{ checked: why === w }} style={[styles.choice, why === w && styles.choiceOn]}>
            <View style={[styles.radio, why === w && styles.radioOn]} />
            <Text style={[styles.label, { flex: 1 }]}>{w}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setAlsoBlock((b) => !b)} accessibilityRole="checkbox" accessibilityState={{ checked: alsoBlock }} style={styles.choice}>
          <View style={[styles.box, alsoBlock && styles.boxOn]}>{alsoBlock ? <Icon name="check" size={14} color="#fff" stroke={2.6} /> : null}</View>
          <Text style={[styles.label, { flex: 1 }]}>Also block them</Text>
        </Pressable>
        {err ? <Text style={styles.errorText} accessibilityRole="alert">{err}</Text> : null}
        <PillButton label="Send report" tone="danger" onPress={send} disabled={busy} testID="report-send" />
      </View>
    </Sheet>
  );
}

// ---------------------------------------------------------------- friends sheet (GET /api/friends?user_id=)

function FriendsSheet({ open, uid, first, onClose, onChanged }: {
  open: null | 'friends' | 'requests' | 'teachers'; uid: number; first: string; onClose: () => void; onChanged: (f: Friends) => void;
}) {
  const { api } = useSession();
  const [data, setData] = useState<Friends | null>(null);
  const [tab, setTab] = useState<'requests' | 'friends' | 'sent' | 'teachers'>('friends');
  const [done, setDone] = useState<Record<number, string>>({});
  const [sure, setSure] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(
    () => api.old<Friends>(`/api/friends?user_id=${uid}`).then((d) => { setData(d); setErr(null); return d; }).catch((e) => { setErr(messageOf(e, 'Couldn’t load friends.')); return null; }),
    [api, uid],
  );
  useEffect(() => {
    if (!open) return;
    setTab(open);
    setDone({});
    setSure(null);
    void load();
  }, [open, load]);

  const tabs: [typeof tab, string, number][] = data?.is_me
    ? [['requests', 'Requests', data.incoming.length], ['friends', 'Friends', data.friends.length], ['sent', 'Sent', data.sent.length], ['teachers', 'Teachers', data.teachers.length]]
    : [['friends', 'Friends', data?.friends.length ?? 0]];
  const shown = tabs.some((t) => t[0] === tab) ? tab : 'friends';

  const act = async (p: FriendPerson, what: 'accept' | 'decline' | 'remove' | 'cancel' | 'unfollow') => {
    if (what === 'remove' && sure !== p.id) { setSure(p.id); return; }
    try {
      if (what === 'accept' || what === 'decline') await api.old(`/api/friend-requests/${p.request_id}/respond`, { method: 'POST', body: { action: what } });
      else await api.old(`/api/users/${p.id}/follow`, { method: 'DELETE' });
      setDone((d) => ({ ...d, [p.id]: { accept: 'Friends', decline: 'Declined', remove: 'Removed', cancel: 'Cancelled', unfollow: 'Unfollowed' }[what] }));
      const d = await load();
      if (d) onChanged(d);
    } catch (e) {
      setDone((d) => ({ ...d, [p.id]: messageOf(e, 'Couldn’t do that.') }));
    }
  };

  const list = !data ? [] : shown === 'requests' ? data.incoming : shown === 'friends' ? data.friends : shown === 'sent' ? data.sent : data.teachers;
  const empty = shown === 'requests' ? 'No friend requests right now.'
    : shown === 'friends' ? (data?.is_me ? 'No friends yet. Open a learner’s profile and tap Add friend.' : 'No friends to show yet.')
      : shown === 'sent' ? 'You have no requests waiting for an answer.' : 'You don’t follow any teachers yet.';

  return (
    <Sheet visible={!!open} onClose={onClose} title={data?.is_me ? 'Friends & teachers' : `${first}'s friends`}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
        {tabs.map(([k, l, n]) => (
          <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: shown === k }} style={[styles.tab, { height: 36 }, shown === k && styles.tabOn]} testID={`fr-tab-${k}`}>
            <Text style={[styles.tabText, shown === k && { color: fgc('#fff') }]}>{l} {n}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {err ? <Text style={styles.errorText}>{err}</Text> : null}
      {!data && !err ? <ActivityIndicator color={palette.blue} style={{ margin: 20 }} /> : null}
      <ScrollView style={{ maxHeight: 380 }}>
        {data && !list.length ? <Text style={[styles.meta, { textAlign: 'center', paddingVertical: 20 }]}>{empty}</Text> : null}
        {list.map((p) => (
          <View key={p.id} style={styles.frRow}>
            <Pressable onPress={() => { onClose(); router.push({ pathname: '/profile/[id]', params: { id: String(p.id) } }); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }} accessibilityRole="link">
              <Avatar url={p.avatar_url} initials={p.initials} id={p.id} size={40} />
              <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>{p.name}</Text>
            </Pressable>
            {done[p.id] ? <Text style={styles.meta}>{done[p.id]}</Text> : (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {shown === 'requests' ? (
                  <>
                    <PillButton label="Accept" onPress={() => act(p, 'accept')} testID={`fr-accept-${p.id}`} />
                    <PillButton label="Decline" tone="quiet" onPress={() => act(p, 'decline')} />
                  </>
                ) : null}
                {shown === 'friends' && data?.is_me ? <PillButton label={sure === p.id ? 'Tap again to remove' : 'Remove'} tone={sure === p.id ? 'danger' : 'quiet'} onPress={() => act(p, 'remove')} /> : null}
                {shown === 'sent' ? <PillButton label="Cancel" tone="quiet" onPress={() => act(p, 'cancel')} /> : null}
                {shown === 'teachers' ? <PillButton label="Unfollow" tone="quiet" onPress={() => act(p, 'unfollow')} /> : null}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </Sheet>
  );
}

// ---------------------------------------------------------------- learner tabs

function Empty({ icon, text, children }: { icon: IconName; text: string; children?: React.ReactNode }) {
  return (
    <Surface style={styles.empty}>
      <Icon name={icon} size={30} color={palette.inkFaint} />
      <Text style={[styles.body, { textAlign: 'center' }]}>{text}</Text>
      {children}
    </Surface>
  );
}

function Tile({ icon, color, bg, value, label, sub }: { icon: IconName; color: string; bg: string; value: string; label: string; sub: string }) {
  return (
    <View style={styles.tile}>
      <View style={[styles.tileIcon, { backgroundColor: bg }]}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.meta, { fontSize: 12 }]}>{sub}</Text>
    </View>
  );
}

function ProgressTab({ d, own, onSeeAll }: { d: LearnerData | null; own: boolean; onSeeAll: () => void }) {
  if (!d) return <ActivityIndicator color={palette.blue} style={{ margin: 30 }} />;
  if (d.hidden?.includes('progress')) return <Empty icon="lock" text="This learner keeps their level and EP private." />;
  if (!d.has_data) {
    return (
      <Empty icon="chart" text={own ? 'Your progress appears here after you open your dashboard. Enroll in a course and complete a module to get started.' : 'This learner hasn’t shared any progress yet.'}>
        {own ? <PillButton label="Go to dashboard" onPress={() => router.replace('/')} /> : null}
      </Empty>
    );
  }
  const st = d.stats;
  const courses = [...(st.courses || [])].sort((a, b) => (b.progress || 0) - (a.progress || 0));
  const earned = d.achievements.filter((a) => a.unlocked).sort((a, b) => Date.parse(b.unlocked_at ?? '') - Date.parse(a.unlocked_at ?? '')).slice(0, 6);
  return (
    <View style={{ gap: 12 }}>
      <Surface style={{ padding: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={styles.lvl}><Text style={styles.lvlSmall}>LVL</Text><Text style={styles.lvlNum}>{st.level}</Text></View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.label}>Level {st.level} · {Number(st.ep).toLocaleString()} total EP</Text>
            <Bar value={Number(st.level_progress) || 0} height={8} />
            <Text style={styles.meta}>{st.ep_to_next} EP to Level {st.level + 1}</Text>
          </View>
        </View>
        {!d.hidden?.includes('rank') ? (
          <View style={styles.rank}>
            <Text style={styles.rankNum}>{d.rank ? ordinal(d.rank) : '—'}</Text>
            <Text style={[styles.meta, { flex: 1 }]}>
              {d.rank ? `of ${d.ranked_total} learners this month · ${Number(st.ep_month ?? st.ep_week ?? 0).toLocaleString()} EP` : 'No EP earned this month yet'}
            </Text>
            {d.top_percent ? <Text style={[styles.pill, { backgroundColor: palette.butter, color: fgc('#9A6A10') }]}>Top {d.top_percent}%</Text> : null}
          </View>
        ) : null}
      </Surface>
      <View style={styles.tiles}>
        {!d.hidden?.includes('streak') ? (
          <>
            <Tile icon="flame" color="#E07A2E" bg={palette.peach} value={String(st.quiz_streak || 0)} label="Quiz streak" sub={`Best: ${st.best_quiz_streak || 0} day${st.best_quiz_streak === 1 ? '' : 's'}`} />
            <Tile icon="layers" color="#6550C4" bg={palette.lilac} value={String(st.module_streak || 0)} label="Module streak" sub={`Best: ${st.best_module_streak || 0}`} />
          </>
        ) : null}
        <Tile icon="award" color="#1F8A6A" bg={palette.mint} value={st.score_grade || '—'} label="Overall grade"
          sub={st.score_grade ? (st.avg_score != null ? `${st.avg_score}% average` : st.grade_note || 'From your results') : st.score_subjects ? 'Needs more results' : 'No results yet'} />
        <Tile icon="star" color={palette.blue} bg={palette.sky} value={st.total_score != null ? `${st.total_score} / ${st.total_possible}` : '—'} label="Total score"
          sub={st.total_score != null ? `${st.score_subjects} subject${st.score_subjects === 1 ? '' : 's'} × 100` : 'No results yet'} />
      </View>
      <Surface style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={styles.h3}>Course progress</Text>
          {d.updated ? <Text style={styles.meta}>Updated {d.updated}</Text> : null}
        </View>
        {courses.length ? courses.map((c) => (
          <View key={c.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>{c.name}</Text>
              <Text style={styles.label}>{Math.round(c.progress || 0)}%</Text>
            </View>
            <Bar value={c.progress || 0} color={c.progress >= 100 ? palette.teal : palette.blue} />
          </View>
        )) : <Text style={styles.meta}>Not enrolled in any courses yet.</Text>}
      </Surface>
      {!d.hidden?.includes('achievements') ? (
        <Surface style={{ padding: 16, gap: 10 }}>
          <SectionTitle title="Recent achievements" action="See all" onAction={onSeeAll} />
          {earned.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{earned.map((a) => <MiniBadge key={a.key} a={a} />)}</View> : <Text style={styles.meta}>No achievements yet.</Text>}
        </Surface>
      ) : null}
    </View>
  );
}

function MiniBadge({ a }: { a: Achievement }) {
  return (
    <View style={{ alignItems: 'center', width: 84, gap: 4 }} accessibilityLabel={`${a.title}, ${a.tier_label}`}>
      <View style={[styles.medal, { backgroundColor: a.unlocked ? `${a.color}22` : palette.paper, borderColor: a.unlocked ? a.tier_color : palette.line }]}>
        <Icon name={a.unlocked ? fromFa(a.icon) : 'lock'} size={22} color={a.unlocked ? a.color : palette.inkFaint} />
      </View>
      <Text style={[styles.meta, { fontSize: 12, textAlign: 'center', color: palette.ink }]} numberOfLines={2}>{a.title}</Text>
    </View>
  );
}

function BadgesTab({ d }: { d: LearnerData | null }) {
  if (!d) return <ActivityIndicator color={palette.blue} style={{ margin: 30 }} />;
  if (d.hidden?.includes('achievements')) return <Empty icon="lock" text="This learner keeps their achievements private." />;
  const earned = d.achievements.filter((a) => a.unlocked);
  const next = d.achievements.filter((a) => !a.unlocked && a.percent > 0).sort((a, b) => b.percent - a.percent).slice(0, 8);
  return (
    <View style={{ gap: 12 }}>
      <Surface style={{ padding: 16, gap: 10 }}>
        <Text style={styles.h3}>Earned ({earned.length})</Text>
        {earned.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{earned.map((a) => <MiniBadge key={a.key} a={a} />)}</View> : <Text style={styles.meta}>No achievements yet.</Text>}
      </Surface>
      {next.length ? (
        <Surface style={{ padding: 16, gap: 12 }}>
          <Text style={styles.h3}>Working towards</Text>
          {next.map((a) => (
            <View key={a.key} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>{a.title}</Text>
                <Text style={styles.meta}>{a.progress} / {a.target}</Text>
              </View>
              <Text style={[styles.meta, { fontSize: 12 }]}>{a.description}</Text>
              <Bar value={a.percent} color={a.tier_color || palette.blue} />
            </View>
          ))}
        </Surface>
      ) : null}
    </View>
  );
}

function CareerTab({ uid, first }: { uid: number; first: string }) {
  const { api } = useSession();
  const [d, setD] = useState<CareerData | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    api.old<CareerData>(`/api/career/profile/${uid}`).then(setD).catch(() => setErr(true));
  }, [api, uid]);
  if (err) return <Empty icon="alert" text="Couldn’t load the career right now." />;
  if (!d) return <ActivityIndicator color={palette.blue} style={{ margin: 30 }} />;
  if (!d.career) {
    return d.own
      ? <Empty icon="target" text="You haven’t chosen a dream career yet."><PillButton label="Choose my career" onPress={() => router.push('/career')} /></Empty>
      : <Empty icon="briefcase" text={`${first} hasn’t chosen a dream career yet.`} />;
  }
  const c = d.career;
  return (
    <View style={{ gap: 12 }}>
      <Surface style={{ padding: 16, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={[styles.medal, { backgroundColor: palette.peach, borderColor: 'transparent' }]}><Icon name={fromFa(c.icon)} size={22} color="#C8602D" /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.overline}>DREAM CAREER</Text>
            <Text style={styles.h3}>Future {c.name.toLowerCase()}</Text>
          </View>
          {c.readiness != null ? <Text style={styles.rankNum}>{c.readiness}%</Text> : null}
        </View>
        <Text style={styles.meta}>Field: {c.area_label} · After school: {c.training} · {c.years}{c.chosen_at ? ` · Chosen ${timeAgo(c.chosen_at)}` : ''}</Text>
        {c.readiness != null ? <><Text style={styles.label}>Readiness</Text><Bar value={c.readiness} color={palette.teal} height={8} /></> : null}
      </Surface>
      <Surface style={{ padding: 16, gap: 12 }}>
        <Text style={styles.h3}>Subjects</Text>
        {c.subjects.length ? c.subjects.map((x) => {
          const graded = x.score != null;
          const ok = graded && (x.score ?? 0) >= x.target;
          return (
            <View key={x.name} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[styles.label, { flex: 1 }]}>{x.name}</Text>
                <Text style={[styles.label, { color: !x.course ? palette.inkMuted : ok ? palette.teal : graded ? '#C8602D' : palette.inkMuted }]}>
                  {!x.course ? 'No course' : graded ? x.letter : x.status === 'not_started' ? 'Not started' : 'No tests'}
                </Text>
              </View>
              <Text style={[styles.meta, { fontSize: 12 }]}>Needs {x.need_letter}{x.course ? ` · ${x.done_pct || 0}% done` : ''}</Text>
              {x.course ? <Bar value={graded ? Number(x.score) : 0} color={ok ? palette.teal : palette.amber} /> : null}
            </View>
          );
        }) : <Text style={styles.meta}>Subjects show after {d.own ? 'you open' : `${first} opens`} the Career page.</Text>}
      </Surface>
      <Surface style={{ padding: 16, gap: 10 }}>
        <Text style={styles.h3}>Career badge</Text>
        {c.badge.levels.map((l) => (
          <View key={l.level} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name={l.earned ? 'checkCircle' : 'lock'} size={20} color={l.earned ? palette.teal : palette.inkFaint} />
            <Text style={[styles.label, { flex: 1, color: l.earned ? palette.ink : palette.inkMuted }]}>{l.title}</Text>
            <Text style={styles.meta}>{l.earned ? 'Earned' : ''}</Text>
          </View>
        ))}
      </Surface>
    </View>
  );
}

function LeadersTab({ uid }: { uid: number }) {
  const { api } = useSession();
  const [scope, setScope] = useState<'all' | 'following'>('all');
  const [d, setD] = useState<{ entries: LbEntry[]; message?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.old<{ entries: LbEntry[] }>(`/api/leaderboard?scope=${scope}&focus=${uid}`)
      .then((r) => { if (alive) { setD(r); setErr(null); } })
      .catch((e) => alive && setErr(messageOf(e, 'Couldn’t load the leaderboard.')));
    return () => { alive = false; };
  }, [api, uid, scope]);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['all', 'All learners'], ['following', 'You & your friends']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => { setD(null); setScope(k); }} accessibilityRole="button" accessibilityState={{ selected: scope === k }} style={[styles.tab, { height: 36 }, scope === k && styles.tabOn]}>
            <Text style={[styles.tabText, scope === k && { color: fgc('#fff') }]}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={() => router.push('/leaderboard')} accessibilityRole="link"><Text style={styles.link}>Ranked by EP earned this month · Full leaderboard</Text></Pressable>
      {err ? <Empty icon="alert" text={err} /> : null}
      {!d && !err ? <ActivityIndicator color={palette.blue} style={{ margin: 30 }} /> : null}
      {d && !d.entries.length ? <Empty icon="trophy" text="Nobody has earned EP this month yet." /> : null}
      {d?.entries.length ? (
        <Surface style={{ paddingVertical: 4 }}>
          {d.entries.slice(0, 20).map((e) => (
            <Pressable
              key={e.id}
              onPress={() => !e.is_focus && router.push({ pathname: '/profile/[id]', params: { id: String(e.id) } })}
              style={[styles.lbRow, e.is_focus && { backgroundColor: palette.blueSoft }]}
              accessibilityRole="button"
            >
              <Text style={styles.lbRank}>{e.rank}</Text>
              <Avatar url={e.avatar_url} initials={e.initials} id={e.id} size={36} />
              <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>{e.name}{e.is_me ? ' (you)' : ''}</Text>
              <Text style={styles.meta}>{Number(e.ep_month || 0).toLocaleString()} EP</Text>
            </Pressable>
          ))}
        </Surface>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- teacher tabs

function UploadsTab({ uid }: { uid: number }) {
  const { api } = useSession();
  const [list, setList] = useState<{ id: number; title: string; category?: string }[] | null>(null);
  useEffect(() => {
    api.old<{ resources: { id: number; title: string; category?: string }[] }>(`/api/resources/user/${uid}`).then((d) => setList(d.resources || [])).catch(() => setList([]));
  }, [api, uid]);
  if (!list) return <ActivityIndicator color={palette.blue} style={{ margin: 30 }} />;
  if (!list.length) return <Empty icon="image" text="No uploads yet" />;
  return (
    <Surface style={{ paddingVertical: 4 }}>
      {list.map((r) => (
        <Pressable key={r.id} onPress={() => router.push({ pathname: '/resource/[id]', params: { id: String(r.id) } })} style={styles.lbRow} accessibilityRole="button">
          <Icon name="fileText" size={20} color={palette.blue} />
          <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>{r.title}</Text>
          <Icon name="chevronRight" size={16} color={palette.inkFaint} />
        </Pressable>
      ))}
    </Surface>
  );
}

function LiveTab({ uid, own }: { uid: number; own: boolean }) {
  const { api } = useSession();
  const [list, setList] = useState<LiveClass[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.old<{ classes: LiveClass[] }>(`/api/users/${uid}/live-classes`).then((d) => setList(d.classes || [])).catch((e) => setErr(messageOf(e, 'Couldn’t load live classes.')));
  }, [api, uid]);
  const sorted = useMemo(() => {
    const order = { live: 0, upcoming: 1, ended: 2 };
    return (list ?? []).map((c) => ({ c, s: classStatus(c) })).sort((a, b) =>
      a.s !== b.s ? order[a.s] - order[b.s] : a.s === 'ended' ? Date.parse(b.c.scheduled_at) - Date.parse(a.c.scheduled_at) : Date.parse(a.c.scheduled_at) - Date.parse(b.c.scheduled_at));
  }, [list]);
  if (err) return <Empty icon="alert" text={err} />;
  if (!list) return <ActivityIndicator color={palette.blue} style={{ margin: 30 }} />;
  if (!list.length) return <Empty icon="video" text={own ? 'You haven’t scheduled a live class yet. Your classes show here for learners.' : 'No live classes yet. Follow this teacher to hear when they schedule one.'} />;
  const up = sorted.filter((x) => x.s !== 'ended').length;
  const peak = Math.max(0, ...list.map((c) => Number(c.peak_viewers) || 0));
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.tiles}>
        <Tile icon="video" color={palette.blue} bg={palette.sky} value={String(list.length)} label="Classes created" sub="" />
        <Tile icon="calendar" color="#9A6A10" bg={palette.butter} value={String(up)} label="Upcoming" sub="" />
        <Tile icon="users" color="#1F8A6A" bg={palette.mint} value={String(peak)} label="Most learners at once" sub="" />
      </View>
      {sorted.map(({ c, s }) => {
        const d = new Date(c.scheduled_at);
        return (
          <Surface key={c.id} style={{ padding: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.label, { flex: 1 }]}>{c.title || 'Untitled class'}</Text>
              <Text style={[styles.pill, s === 'live' ? { backgroundColor: palette.dangerSoft, color: palette.danger } : s === 'upcoming' ? { backgroundColor: palette.butter, color: fgc('#9A6A10') } : { backgroundColor: palette.paper, color: palette.inkMuted }]}>
                {{ live: 'Live now', upcoming: 'Upcoming', ended: 'Ended' }[s]}
              </Text>
            </View>
            {c.description ? <Text style={styles.meta}>{c.description}</Text> : null}
            <Text style={styles.meta}>
              {Number.isNaN(d.getTime()) ? 'Time to be announced' : `${d.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} EAT`} · {Number(c.duration_minutes) > 0 ? c.duration_minutes : 60} min
            </Text>
            {s !== 'ended' ? (
              <View style={{ flexDirection: 'row' }}>
                <PillButton label={s === 'live' ? 'Watch now' : 'Open class'} tone={s === 'live' ? 'blue' : 'quiet'} onPress={() => router.push({ pathname: '/live/[id]', params: { id: String(c.id) } })} />
              </View>
            ) : null}
          </Surface>
        );
      })}
    </View>
  );
}

function Stars({ n, size = 14 }: { n: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={`${n.toFixed(1)} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Text key={i} style={{ fontSize: size, color: i <= Math.round(n) ? palette.amber : palette.lineStrong }}>★</Text>)}
    </View>
  );
}

function RatingsTab({ uid, own, toast }: { uid: number; own: boolean; toast: Toast }) {
  const { api } = useSession();
  const [rt, setRt] = useState<Ratings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [reported, setReported] = useState<Record<number, string>>({});
  const load = useCallback(
    () => api.old<Ratings>(`/api/users/${uid}/ratings`).then((r) => { setRt(r); setErr(null); if (r.my_review) { setStars(r.my_review.stars); setComment(r.my_review.comment || ''); } }).catch((e) => setErr(messageOf(e, 'Couldn’t load ratings.'))),
    [api, uid],
  );
  useEffect(() => {
    void load();
  }, [load]);
  if (err) return <Empty icon="alert" text={err} />;
  if (!rt) return <ActivityIndicator color={palette.blue} style={{ margin: 30 }} />;
  const submit = async () => {
    if (!stars) { toast.show('Please pick a star rating first.', true); return; }
    setBusy(true);
    try {
      const was = !!rt.my_review;
      await api.old(`/api/users/${uid}/ratings`, { method: 'POST', body: { stars, comment: comment.trim() } });
      await load();
      toast.show(was ? 'Your review was updated' : 'Thanks! Your review was posted');
    } catch (e) {
      toast.show(messageOf(e, 'Couldn’t save your review.'), true);
    } finally {
      setBusy(false);
    }
  };
  const report = async (id: number) => {
    try {
      await api.old(`/api/ratings/${id}/report`, { method: 'POST', body: {} });
      setReported((r) => ({ ...r, [id]: 'Reported. Thank you.' }));
    } catch (e) {
      setReported((r) => ({ ...r, [id]: messageOf(e, 'Couldn’t report it.') }));
    }
  };
  const avg = Number(rt.average || 0);
  return (
    <View style={{ gap: 12 }}>
      {rt.count ? (
        <Surface style={{ padding: 16, flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={styles.bigNum}>{avg.toFixed(1)}<Text style={styles.meta}> / 5</Text></Text>
            <Stars n={avg} />
            <Text style={styles.meta}>{plural(rt.count, 'rating')}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            {[5, 4, 3, 2, 1].map((n) => {
              const c = Number(rt.distribution?.[n] ?? rt.distribution?.[String(n)]) || 0;
              return (
                <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[styles.meta, { width: 14 }]}>{n}</Text>
                  <View style={{ flex: 1 }}><Bar value={rt.count ? (c / rt.count) * 100 : 0} color={palette.amber} /></View>
                  <Text style={[styles.meta, { width: 20, textAlign: 'right' }]}>{c}</Text>
                </View>
              );
            })}
          </View>
        </Surface>
      ) : null}
      {!own ? (
        <Surface style={{ padding: 16, gap: 10 }}>
          {rt.can_review === false ? (
            <Text style={styles.meta}>You can review this teacher after a lesson or a live class with them.</Text>
          ) : (
            <>
              <Text style={styles.h3}>{rt.my_review ? 'Update your review' : 'Leave a review'}</Text>
              <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable key={n} onPress={() => { tap('select'); setStars(n); }} accessibilityRole="radio" accessibilityState={{ checked: stars === n }} accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} hitSlop={4} testID={`star-${n}`}>
                    <Text style={{ fontSize: 30, color: n <= stars ? palette.amber : palette.lineStrong }}>★</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={comment}
                onChangeText={(t) => setComment(t.slice(0, 500))}
                multiline
                placeholder="Share your experience with this teacher (optional). Don't include phone numbers or links."
                placeholderTextColor={palette.inkFaint}
                style={styles.input}
                accessibilityLabel="Your review (optional)"
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.meta, { flex: 1 }]}>{stars ? `${stars} of 5 stars` : 'Pick a star rating'}</Text>
                <PillButton label={rt.my_review ? 'Update review' : 'Submit review'} onPress={submit} disabled={busy} />
              </View>
            </>
          )}
        </Surface>
      ) : null}
      {!rt.count ? <Empty icon="star" text={own ? 'No ratings yet. Reviews from your learners will appear here.' : 'No ratings yet.'} /> : null}
      {rt.reviews.map((r) => (
        <Surface key={r.id} style={{ padding: 14, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.label, { flex: 1 }]}>{r.reviewer_name}</Text>
            <Stars n={r.stars} size={12} />
          </View>
          {r.comment ? <Text style={styles.body}>{r.comment}</Text> : null}
          <Text style={[styles.meta, { fontSize: 12 }]}>{timeAgo(r.created_at)}</Text>
          {r.reply ? <View style={styles.reply}><Text style={[styles.meta, { color: palette.ink }]}>Teacher’s answer: {r.reply}</Text></View> : null}
          {r.id && !r.mine && !own ? (
            reported[r.id] ? <Text style={styles.meta}>{reported[r.id]}</Text> : <Pressable onPress={() => report(r.id)} accessibilityRole="button" hitSlop={6}><Text style={[styles.meta, { color: palette.danger }]}>Report</Text></Pressable>
          ) : null}
        </Surface>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  error: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  hero: { marginTop: 8, borderRadius: 16, paddingVertical: 28, paddingHorizontal: 20, backgroundColor: isDark ? '#232B52' : '#14193B', overflow: 'hidden' },
  heroMark: { position: 'absolute', width: 180, height: 180, borderRadius: 24, right: -70, top: -80, backgroundColor: '#4361EE', opacity: 0.35, transform: [{ rotate: '45deg' }] },
  heroBadge: { fontFamily: font.textSemi, fontSize: 12, lineHeight: 16, color: '#F9B233', marginTop: 8, textAlign: 'center' },
  heroNote: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: '#C3CAEB', textAlign: 'center', marginTop: 2 },
  head: { marginTop: 16, gap: 16 },
  dp: { width: 140, height: 140 },
  previewPic: { width: 110, height: 110, alignSelf: 'center' },
  name: { fontFamily: font.display, fontSize: 28, lineHeight: 34, color: '#FFFFFF', textAlign: 'center' },
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 8 },
  countText: { fontFamily: font.text, fontSize: 14, color: palette.inkSoft },
  countNum: { fontFamily: font.display, fontSize: 18, color: palette.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { alignSelf: 'flex-start', fontFamily: font.textSemi, fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  label: type.label,
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  overline: { ...type.overline, fontSize: 11 },
  h3: { fontFamily: font.textHeavy, fontSize: 16, color: palette.ink },
  link: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, backgroundColor: palette.surface },
  bannerIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  review: { height: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  reviewText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  more: { height: 40, minWidth: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface },
  moreDots: { fontFamily: font.textHeavy, fontSize: 16, color: palette.inkSoft, marginTop: -4 },
  input: { minHeight: 84, borderRadius: radii.field, borderWidth: 1, borderColor: palette.lineStrong, padding: 12, fontFamily: font.text, fontSize: 15, color: palette.ink, textAlignVertical: 'top', backgroundColor: palette.surface },
  tabs: { gap: 8, paddingVertical: 16 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: 'transparent', borderWidth: 0 },
  tabOn: { backgroundColor: isDark ? palette.blue : '#14193B' },
  tabText: { fontFamily: font.textSemi, fontSize: 14, color: palette.inkSoft },
  note: { padding: 24, marginTop: 16, gap: 14, alignItems: 'stretch' },
  noteIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  noteTitle: { fontFamily: font.display, fontSize: 21, lineHeight: 27, color: palette.ink, textAlign: 'center' },
  empty: { padding: 24, alignItems: 'center', gap: 12 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  // white cards like the rest of the app; the colour stays only in the small icon tile
  tile: { flexGrow: 1, flexBasis: '45%', borderRadius: 16, padding: 14, gap: 2, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  tileIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  tileValue: { fontFamily: font.textHeavy, fontSize: 22, color: palette.ink, marginTop: 4 },
  lvl: { width: 58, height: 58, borderRadius: 16, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  lvlSmall: { fontFamily: font.textBold, fontSize: 10, color: palette.blueInk, letterSpacing: 0.8 },
  lvlNum: { fontFamily: font.textHeavy, fontSize: 22, color: palette.blueInk, lineHeight: 26 },
  rank: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: palette.line },
  rankNum: { fontFamily: font.textHeavy, fontSize: 22, color: palette.ink },
  bigNum: { fontFamily: font.textHeavy, fontSize: 30, color: palette.ink },
  medal: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  lbRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  lbRank: { width: 24, fontFamily: font.textHeavy, fontSize: 15, color: palette.inkSoft, textAlign: 'center' },
  frRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: palette.line },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'transparent', backgroundColor: palette.surface },
  choiceOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: palette.lineStrong },
  radioOn: { borderColor: palette.blue, backgroundColor: palette.blue },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  reply: { backgroundColor: palette.paper, borderRadius: 12, padding: 10 },
});
