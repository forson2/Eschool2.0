import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { tap } from '@/components/auth/Buttons';
import { Icon, type IconName } from '@/components/Icon';
import { ChoiceRow, Sheet } from '@/components/settings/kit';
import type { Hub } from '@/components/strategies/hub';
import { FitQuiz } from '@/components/strategies/ToolModal';
import { font, palette, radii, type } from '@/constants/theme';
import {
  CAT_LABEL, EVIDENCE, SELF_REPORT, SHORT, STAGE, STRATEGIES, actionFor, byId, courseName, fmtClock, getTimer, modeLen, onTimer, setTimer,
  spinTask, type Timer,
} from '@/lib/strategies';
import { Tap } from '@/components/motion';
import { fgc } from '@/lib/appearance';

const COURSE_ICON: Record<string, { icon: IconName; bg: string; fg: string }> = {
  math: { icon: 'sqrt', bg: palette.sky, fg: fgc('#2F6FC2') },
  csl: { icon: 'hands', bg: palette.mint, fg: fgc('#1F8A6A') },
  english: { icon: 'book', bg: palette.lilac, fg: fgc('#6A55C8') },
  kiswahili: { icon: 'language', bg: palette.peach, fg: fgc('#C2622D') },
};
const formatDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** For me: today's reviews, the focus timer, a strategy picked from your own work, the quiz, Surprise me, and your list. */
export function ForMe({ hub, error }: { hub: Hub; error: string | null }) {
  const { me } = hub;
  if (!me)
    return error ? (
      <View style={styles.box}>
        <Text style={styles.h2}>Couldn’t load your plan</Text>
        <Text style={type.small}>{error}</Text>
      </View>
    ) : (
      <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} />
    );
  return (
    <View style={{ gap: 14 }}>
      <Reviews hub={hub} />
      <FocusTimer hub={hub} />
      {me.pick ? <Pick hub={hub} /> : null}
      <View style={[styles.box, { backgroundColor: palette.sky, borderColor: 'transparent' }]}>
        <Text style={styles.h2}>Which strategies suit you?</Text>
        <Text style={styles.body}>5 quick questions about how you study. Get your top 3 strategies and add them to your list.</Text>
        <Btn icon="sparkle" title="Take the 1-minute quiz" kind="ghostWhite" onPress={() => openFit(hub)} />
      </View>
      <SurpriseMe hub={hub} />
      <Text style={styles.lbl}>Strategies I’m using</Text>
      <Using hub={hub} />
    </View>
  );
}

function openFit(hub: Hub) {
  const add = async (top: number[]) => {
    try {
      await hub.api.old('/api/strategies/use', { method: 'POST', body: { sids: top, on: true } });
      hub.closeTool();
      hub.note('Added! They’re under “Strategies I’m using”.');
      void hub.refresh();
    } catch (e) {
      hub.closeTool();
      hub.note(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  hub.openTool('Which strategies suit you?', '5 quick questions', <FitQuiz onAdd={add} onClose={hub.closeTool} busy={false} />);
}

function Head({ icon, bg, fg, title, badge }: { icon: IconName; bg: string; fg: string; title: string; badge?: string }) {
  return (
    <View style={styles.head}>
      <View style={[styles.ic, { backgroundColor: bg }]}>
        <Icon name={icon} size={18} color={fg} />
      </View>
      <Text style={[styles.h2, { flex: 1 }]}>{title}</Text>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Btn({ title, onPress, kind = 'primary', icon, small, disabled, label }: {
  title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'ghostWhite'; icon?: IconName; small?: boolean; disabled?: boolean; label?: string;
}) {
  const primary = kind === 'primary';
  // a small button in a list is soft blue, so a list of them doesn't shout
  const soft = primary && small;
  const fg = soft ? palette.blue : primary ? '#fff' : palette.ink;
  return (
    <Tap
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      style={({ pressed }) => [
        styles.btn, small && styles.btnSmall,
        { backgroundColor: soft ? palette.blueSoft : primary ? palette.blue : kind === 'ghostWhite' ? '#fff' : palette.paper },
        disabled && { opacity: 0.55 },
      ]}
    >
      {icon ? <Icon name={icon} size={small ? 14 : 16} color={fg} stroke={2} /> : null}
      <Text style={[styles.btnText, small && { fontSize: 13.5 }, { color: fg }]}>{title}</Text>
    </Tap>
  );
}

// ---------------------------------------------------------------- Review today (spaced repetition)
function Reviews({ hub }: { hub: Hub }) {
  const me = hub.me!;
  return (
    <View style={styles.box} testID="review-box">
      <Head icon="refresh" bg={palette.lilac} fg="#6A55C8" title="Review today" badge={me.reviews_due ? `${me.reviews_due} due` : undefined} />
      {!me.reviews.length ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{me.modules_passed ? 'All caught up!' : 'Nothing to review yet'}</Text>
            <Text style={type.small}>
              {me.modules_passed
                ? me.next_review ? `Next review: ${formatDay(me.next_review)}.` : 'Every module you passed has been reviewed.'
                : 'Pass a module in Explore Courses and it comes back here the next day.'}
            </Text>
          </View>
          {!me.modules_passed ? <Btn small kind="ghost" title="Courses" onPress={() => router.push('/courses')} /> : null}
        </View>
      ) : (
        me.reviews.map((r) => {
          const ic = COURSE_ICON[r.course] ?? { icon: 'book' as IconName, bg: palette.sky, fg: palette.blue };
          return (
            <View key={`${r.course}:${r.module}`} style={styles.row} testID="review-item">
              <View style={[styles.ic, { backgroundColor: ic.bg }]}>
                <Icon name={ic.icon} size={18} color={ic.fg} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle} numberOfLines={2}>{SHORT(r.cname)} · {hub.moduleName(r.course, r.module)}</Text>
                <Text style={type.small}>
                  {r.stage ? 'Last reviewed ' : 'Passed '}{r.days_since}{r.days_since === 1 ? ' day' : ' days'} ago · {STAGE[r.stage]} review
                </Text>
              </View>
              <Btn small title="Quick quiz" label={`Quick quiz on ${hub.moduleName(r.course, r.module)}`} onPress={() => void hub.startReview(r.course, r.module)} />
            </View>
          );
        })
      )}
      {me.reviews_due > me.reviews.length ? <Text style={styles.foot}>+{me.reviews_due - me.reviews.length} more after these.</Text> : null}
      <Text style={styles.foot}>Spaced repetition: a module you passed comes back after 1, 3, 7, 14 and 30 days. Each review is a short quiz from that module. +3 EP for each one you pass.</Text>
    </View>
  );
}

// ---------------------------------------------------------------- Focus timer (Pomodoro)
function FocusTimer({ hub }: { hub: Hub }) {
  const me = hub.me!;
  const [t, setT] = useState<Timer>(getTimer);
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState<'subject' | 'len' | 'brk' | null>(null);
  const finishing = useRef(false);
  useEffect(() => onTimer(setT), []);

  // tick while running; when a phase ends, save the focus block (once) and move on
  useEffect(() => {
    if (!t.running) return;
    const finish = async () => {
      if (finishing.current) return;
      finishing.current = true;
      const cur = getTimer();
      tap('success');
      if (cur.mode === 'focus') {
        setTimer({ ...cur, running: false, left: 0, mode: 'break', block: cur.block + 1 }); // block 5 = the long break after 4
        try {
          const d = await hub.api.old<{ ep: number }>('/api/strategies/focus', { method: 'POST', body: { minutes: cur.len, subject: cur.subject } });
          hub.note(`Focus block done! ${d.ep ? `+${d.ep} EP. ` : ''}Take your break.`);
          void hub.refresh();
        } catch (e) {
          hub.note(e instanceof Error ? e.message : 'Please try again.', true);
        }
      } else {
        setTimer({ ...cur, running: false, left: 0, mode: 'focus', block: cur.block > 4 ? 1 : cur.block });
        hub.note('Break over. Ready for the next block?');
      }
      finishing.current = false;
    };
    const tick = () => {
      if (Date.now() >= getTimer().endsAt) void finish();
      else setNow(Date.now());
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [t.running, hub]);

  const total = modeLen(t);
  const left = t.running ? Math.max(0, (t.endsAt - now) / 1000) : t.left || total;
  const progress = Math.max(0, Math.min(1, 1 - left / total));
  const modeText = !t.running && !t.left ? 'Ready' : t.mode === 'focus' ? `Focus · ${Math.min(t.block, 4)} of 4` : t.block > 4 ? 'Long break' : 'Break';
  const onBreak = t.mode !== 'focus';

  const start = () => {
    const cur = getTimer();
    if (cur.running) setTimer({ ...cur, left: (cur.endsAt - Date.now()) / 1000, running: false });
    else setTimer({ ...cur, endsAt: Date.now() + 1000 * (cur.left || modeLen(cur)), left: 0, running: true });
  };
  const stop = () => setTimer({ running: false, mode: 'focus', block: 1, endsAt: 0, left: 0, subject: t.subject, len: t.len, brk: t.brk });
  const week = me.focus.week;
  const max = Math.max(25, ...week.map((x) => x.minutes));
  const wm = me.focus.week_minutes;
  const subject = t.subject ? courseName(me, t.subject) : 'anything';

  return (
    <View style={styles.box} testID="timer-box">
      <Head icon="clock" bg={palette.peach} fg="#C2622D" title="Focus timer (Pomodoro)" />
      <View style={styles.timerRow}>
        <Ring progress={progress} color={onBreak ? '#1F8A6A' : palette.blue}>
          <Text style={styles.clock} testID="timer-time">{fmtClock(left)}</Text>
          <Text style={styles.clockMode}>{modeText}</Text>
        </Ring>
        <View style={{ flex: 1, gap: 8 }}>
          <Choice label={`Studying: ${subject}`} onPress={() => setSheet('subject')} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Choice label={`${t.len} min`} onPress={() => setSheet('len')} disabled={t.running} flex />
            <Choice label={`${t.brk} min break`} onPress={() => setSheet('brk')} disabled={t.running} flex />
          </View>
          <View style={styles.dots} accessibilityLabel="Focus blocks in this round">
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={[styles.dot, (i < t.block - (t.mode === 'focus' ? 1 : 0) || t.block > 4) && styles.dotOn]} />
            ))}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn icon={t.running ? 'clock' : 'play'} title={t.running ? 'Pause' : t.left ? 'Resume' : t.mode === 'focus' ? 'Start' : 'Start break'} onPress={start} />
        {t.running || t.left || t.block > 1 || t.mode !== 'focus' ? <Btn kind="ghost" title="Stop" onPress={stop} /> : null}
      </View>
      <Text style={styles.lbl}>Focus this week · {wm >= 60 ? `${Math.floor(wm / 60)} h ${wm % 60} min` : `${wm} min`}</Text>
      <View style={styles.week}>
        {week.map((x, i) => (
          <View key={x.day} style={styles.weekCol} accessibilityLabel={`${x.minutes} minutes`}>
            <View style={[styles.weekBar, { height: Math.max(4, Math.round((46 * x.minutes) / max)) }, !x.minutes && { backgroundColor: palette.line }, x.day === me.today && { backgroundColor: palette.blue }]} />
            <Text style={[styles.weekDay, x.day === me.today && { color: palette.blue }]}>{'MTWTFSS'[i]}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.foot}>
        {me.focus.ep_blocks_left
          ? `+2 EP for each finished block of 20 minutes or more (${me.focus.ep_blocks_left} left today). Long break after 4 blocks.`
          : 'You’ve earned today’s focus EP. Blocks still count toward your week. Long break after 4 blocks.'}
      </Text>

      <Sheet visible={sheet === 'subject'} onClose={() => setSheet(null)} title="What are you studying?">
        <ChoiceRow title="Anything" selected={!t.subject} onPress={() => { setTimer({ ...getTimer(), subject: '' }); setSheet(null); }} />
        {me.courses.map((c) => (
          <ChoiceRow key={c.id} title={SHORT(c.name)} selected={t.subject === c.id} onPress={() => { setTimer({ ...getTimer(), subject: c.id }); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={sheet === 'len'} onClose={() => setSheet(null)} title="Focus length">
        {[25, 40, 50].map((n) => (
          <ChoiceRow key={n} title={`${n} min focus`} selected={t.len === n} onPress={() => { setTimer({ ...getTimer(), len: n, left: 0 }); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={sheet === 'brk'} onClose={() => setSheet(null)} title="Break length">
        {[5, 10].map((n) => (
          <ChoiceRow key={n} title={`${n} min break`} selected={t.brk === n} onPress={() => { setTimer({ ...getTimer(), brk: n, left: 0 }); setSheet(null); }} />
        ))}
      </Sheet>
    </View>
  );
}

function Choice({ label, onPress, disabled, flex }: { label: string; onPress: () => void; disabled?: boolean; flex?: boolean }) {
  return (
    <Tap
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.choice, flex && { flex: 1 }, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.choiceText} numberOfLines={1}>{label}</Text>
      <Icon name="chevronRight" size={14} color={palette.inkFaint} />
    </Tap>
  );
}

/** The timer's circle: a ring that fills (drawn with two half-discs, no extra packages). */
function Ring({ progress, color, children }: { progress: number; color: string; children: React.ReactNode }) {
  const size = 118;
  const deg = progress * 360;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: palette.paper }]} />
      <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', borderRadius: size / 2 }]}>
        <View style={{ position: 'absolute', left: size / 2, width: size / 2, height: size, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: -size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color, transform: [{ rotate: `${Math.min(deg, 180) - 180}deg` }] }} />
        </View>
        {deg > 180 ? (
          <View style={{ position: 'absolute', left: 0, width: size / 2, height: size, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', left: 0, width: size, height: size, borderRadius: size / 2, backgroundColor: color, transform: [{ rotate: `${deg - 360}deg` }] }} />
          </View>
        ) : null}
      </View>
      <View style={{ position: 'absolute', width: size - 16, height: size - 16, borderRadius: (size - 16) / 2, backgroundColor: palette.surface }} />
      <View style={{ alignItems: 'center' }}>{children}</View>
    </View>
  );
}

// ---------------------------------------------------------------- Picked for you
function Pick({ hub }: { hub: Hub }) {
  const p = hub.me!.pick!;
  const s = byId(p.sid)!;
  return (
    <View style={styles.box} testID="pick-box">
      <Head icon="star" bg={palette.mint} fg="#1F8A6A" title={`Picked for you: ${s.title}`} />
      <View style={styles.why}>
        <Text style={styles.body}><Text style={{ fontFamily: font.textBold, color: palette.ink }}>Why: </Text>{p.reason}</Text>
      </View>
      <View style={styles.btnRow}>
        <Btn title={actionFor(hub.me, p.sid, p.course)} onPress={() => void hub.doAction(p.sid, p.course)} />
        <Btn kind="ghost" title="Read the guide" onPress={() => router.push({ pathname: '/strategies/[id]', params: { id: String(p.sid) } })} />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- Surprise me (3 spins a day)
const MODES = [
  { value: 'any', label: 'Any strategy' },
  { value: 'mine', label: 'Only mine' },
  { value: 'quick', label: 'Quick (under 15 min)' },
] as const;
const REEL_ROW = 40;

function SurpriseMe({ hub }: { hub: Hub }) {
  const me = hub.me!;
  const sp = me.spin;
  const [mode, setMode] = useState<'any' | 'mine' | 'quick'>('any');
  const [names, setNames] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const y = useSharedValue(0);
  const reduce = useReducedMotion();
  const reel = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const showing = names ?? [sp.sid ? byId(sp.sid)!.title : '? ? ?'];

  const spin = async () => {
    setBusy(true);
    try {
      const d = await hub.api.old<{ spin: typeof sp; pool: number[] }>('/api/strategies/spin', { method: 'POST', body: { mode } });
      const pool = (d.pool || []).map((id) => byId(id)!.title);
      const from = pool.length > 2 ? pool : STRATEGIES.map((x) => x.title);
      const list = Array.from({ length: 18 }, () => from[Math.floor(Math.random() * from.length)]);
      list.push(byId(d.spin.sid!)!.title);
      setNames(list);
      y.set(0);
      y.set(withTiming(-(list.length - 1) * REEL_ROW, { duration: reduce ? 1 : 1900, easing: Easing.bezier(0.12, 0.75, 0.2, 1) }));
      setTimeout(() => {
        setNames(null);
        y.set(0);
        void hub.refresh();
        setBusy(false);
      }, reduce ? 50 : 2000);
    } catch (e) {
      hub.note(e instanceof Error ? e.message : 'Please try again.', true);
      setBusy(false);
    }
  };

  const go = async () => {
    if (!sp.sid) return;
    if (SELF_REPORT[sp.sid]) {
      try {
        const d = await hub.api.old<{ surprise_ep: number }>('/api/strategies/used-today', { method: 'POST', body: { sid: sp.sid } });
        hub.note(d.surprise_ep ? `Surprise task done! +${d.surprise_ep} EP` : 'Marked as done.');
        void hub.refresh();
      } catch (e) {
        hub.note(e instanceof Error ? e.message : 'Please try again.', true);
      }
      return;
    }
    if (sp.sid === 1 && sp.module != null && sp.course) return hub.practice([sp.course], sp.module);
    if (sp.sid === 5 && sp.course && sp.module != null) return hub.startReview(sp.course, sp.module);
    if (sp.sid === 6) {
      if (sp.module != null && sp.course) hub.setExplainTopic(hub.moduleName(sp.course, sp.module));
      hub.setTab('tools');
      return;
    }
    return hub.doAction(sp.sid, sp.course);
  };

  const s = sp.sid ? byId(sp.sid) : null;
  return (
    <View style={styles.box} testID="spin-box">
      <Head icon="sparkle" bg={palette.rose} fg="#C24A68" title="Surprise me" />
      <Text style={styles.body}>Can’t decide how to study today? Let Eschool pick a strategy and a small task for you.</Text>
      <View style={styles.slot} accessibilityLabel={s ? `Your strategy: ${s.title}` : 'Not spun yet'}>
        <Animated.View style={[{ paddingTop: 0 }, names ? reel : undefined]}>
          {showing.map((n, i) => (
            <Text key={i} style={styles.slotText} numberOfLines={1}>{n}</Text>
          ))}
        </Animated.View>
      </View>
      <View style={styles.modes} accessibilityRole="radiogroup">
        {MODES.map((m) => (
          <Pressable
            key={m.value}
            onPress={() => {
              tap('select');
              setMode(m.value);
            }}
            disabled={sp.done || sp.spins_left === 0}
            accessibilityRole="radio"
            accessibilityState={{ checked: mode === m.value }}
            style={[styles.mode, mode === m.value && styles.modeOn, (sp.done || sp.spins_left === 0) && { opacity: 0.5 }]}
          >
            <Text style={[styles.modeText, mode === m.value && { color: palette.blue }]}>{m.label}</Text>
          </Pressable>
        ))}
      </View>
      {s && !names ? (
        <View style={styles.spinRes} testID="spin-result">
          <Text style={styles.rowTitle}>{s.title}{sp.minutes ? ` · ${sp.minutes} min` : ''}</Text>
          <Text style={type.small}>{s.description}</Text>
          <View style={styles.task}>
            <Text style={styles.body}><Text style={{ fontFamily: font.textBold, color: palette.ink }}>Today’s task: </Text>{spinTask(me, sp, hub.moduleName)}</Text>
          </View>
          {sp.done ? (
            <View style={styles.doneRow}>
              <Icon name="checkCircle" size={18} color="#1F8A6A" />
              <Text style={[styles.body, { color: fgc('#1F8A6A'), flex: 1 }]}>Done for today! Come back tomorrow for a new surprise.</Text>
            </View>
          ) : (
            <View style={styles.btnRow}>
              {SELF_REPORT[s.id] ? (
                <>
                  <Btn small icon="check" title="I did it" onPress={() => void go()} />
                  <Btn small kind="ghost" title="How?" onPress={() => router.push({ pathname: '/strategies/[id]', params: { id: String(s.id) } })} />
                </>
              ) : (
                <Btn small title="Do it now" onPress={() => void go()} />
              )}
              {sp.spins_left > 0 ? <Btn small kind="ghost" title={`Spin again (${sp.spins_left} left)`} disabled={busy} onPress={spin} /> : null}
            </View>
          )}
        </View>
      ) : null}
      {!s || names ? <Btn icon="sparkle" title={busy ? 'Spinning…' : 'Spin'} disabled={busy} onPress={spin} /> : null}
      <Text style={styles.foot}>
        {!s ? 'Do the task today for +5 EP (once a day). 2 free re-spins a day.' : sp.done ? 'You earned today’s +5 EP surprise bonus.' : `Do the task today for +5 EP (once a day).${sp.spins_left ? '' : ' No re-spins left today.'}`}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------- Strategies I'm using
function Using({ hub }: { hub: Hub }) {
  const me = hub.me!;
  if (!me.using.length)
    return (
      <View style={styles.box}>
        <Text style={styles.body}>You haven’t picked any strategies yet. Take the quiz above, or open any guide in All strategies and tap “Use this strategy”.</Text>
      </View>
    );
  return (
    <View style={{ gap: 12 }}>
      {me.using.map((u) => {
        const s = byId(u.sid);
        if (!s) return null;
        const ev = EVIDENCE[s.evidence];
        const main = actionFor(me, s.id);
        const done = main === 'I used it today' && u.today;
        return (
          <View key={u.sid} style={styles.box} testID="using-card">
            <View style={styles.useTop}>
              <View style={styles.chip}><Text style={styles.chipText}>{CAT_LABEL[s.category]}</Text></View>
              <View style={[styles.chip, { backgroundColor: ev.bg }]}><Text style={[styles.chipText, { color: ev.color }]}>{ev.label}</Text></View>
              <View style={{ flex: 1 }} />
              <Pressable
                onPress={async () => {
                  try {
                    await hub.api.old('/api/strategies/use', { method: 'POST', body: { sid: s.id, on: false } });
                    hub.note('Removed from your strategies.');
                    void hub.refresh();
                  } catch (e) {
                    hub.note(e instanceof Error ? e.message : 'Please try again.', true);
                  }
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Stop using ${s.title}`}
              >
                <Icon name="x" size={18} color={palette.inkMuted} />
              </Pressable>
            </View>
            <Text style={styles.rowTitle}>{s.title}</Text>
            <Text style={type.small}>{s.description}</Text>
            <Text style={[type.small, { marginTop: 4 }]}>Used {u.days7} of 7 days</Text>
            <View style={styles.meter}>
              <View style={[styles.meterFill, { width: `${Math.round((100 * u.days7) / 7)}%` }]} />
            </View>
            <View style={styles.btnRow}>
              <Btn small icon={done ? 'check' : undefined} title={done ? 'Done today' : main} disabled={done} onPress={() => void hub.doAction(s.id)} label={done ? `${s.title}: done today` : `${main}: ${s.title}`} />
              <Btn small kind="ghost" title="Guide" label={`Guide: ${s.title}`} onPress={() => router.push({ pathname: '/strategies/[id]', params: { id: String(s.id) } })} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: palette.surface, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: 'transparent' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ic: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  h2: { fontFamily: font.textBold, fontSize: 16.5, lineHeight: 22, color: palette.ink },
  badge: { backgroundColor: palette.lilac, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontFamily: font.textBold, fontSize: 12, color: '#6A55C8' },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  foot: { ...type.small, fontSize: 12.5 },
  lbl: { fontFamily: font.textBold, fontSize: 15, color: palette.ink, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  rowTitle: { fontFamily: font.textBold, fontSize: 15, lineHeight: 21, color: palette.ink },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 44, paddingHorizontal: 16, borderRadius: radii.button, alignSelf: 'flex-start' },
  btnSmall: { height: 36, paddingHorizontal: 12, borderRadius: 12 },
  btnText: { fontFamily: font.textBold, fontSize: 14.5 },
  btnRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  timerRow: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  clock: { fontFamily: font.display, fontSize: 26, color: palette.ink },
  clockMode: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 12, backgroundColor: palette.paper },
  choiceText: { flex: 1, fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: palette.line },
  dotOn: { backgroundColor: palette.blue },
  week: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 66, paddingHorizontal: 4 },
  weekCol: { alignItems: 'center', gap: 4, width: 28 },
  weekBar: { width: 16, borderRadius: 6, backgroundColor: '#B9CCFF' },
  weekDay: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted },
  why: { backgroundColor: palette.mint, borderRadius: 16, padding: 12 },
  slot: { height: REEL_ROW, overflow: 'hidden', borderRadius: 12, backgroundColor: palette.butter, alignItems: 'center' },
  slotText: { height: REEL_ROW, lineHeight: REEL_ROW, fontFamily: font.textBold, fontSize: 16, color: palette.ink, textAlign: 'center' },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mode: { paddingHorizontal: 12, height: 34, borderRadius: radii.pill, borderWidth: 1, borderColor: palette.lineStrong, justifyContent: 'center' },
  modeOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  modeText: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft },
  spinRes: { backgroundColor: palette.paper, borderRadius: 16, padding: 14, gap: 8 },
  task: { backgroundColor: palette.surface, borderRadius: 12, padding: 10 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  useTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { backgroundColor: palette.paper, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkSoft },
  meter: { height: 6, borderRadius: 3, backgroundColor: palette.paper, overflow: 'hidden' },
  meterFill: { height: '100%', backgroundColor: palette.teal, borderRadius: 3 },
});
