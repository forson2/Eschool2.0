import { passwordChecks } from '@eschool/shared';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import {
  FormField,
  Group,
  InfoRow,
  NavRow,
  PageState,
  SettingsPage,
  Sheet,
  SmallButton,
  ToggleRow,
  useConfirm,
  useToast,
} from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';
import { deviceIcon, eventText, when, whenLower, type Security } from '@/lib/settings';
import { bgc, fgc } from '@/lib/appearance';

type SheetKind = 'password' | 'email' | 'backup' | 'code' | null;

export default function SecuritySettings() {
  const { api, user, signOutEverywhere, reloadUser } = useSession();
  const loadSec = useCallback(async () => {
    const [sec, acc] = await Promise.all([
      api.old<Security>('/api/account/security'),
      api.old<{ account: { loginNotifications?: boolean } }>('/api/settings'),
    ]);
    return { ...sec, alerts: acc.account.loginNotifications !== false };
  }, [api]);
  const q = useQueryLike(loadSec);
  const toast = useToast();
  const { confirm, element: confirmSheet } = useConfirm();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const s = q.data;
  const learner = (user?.role ?? 'student') === 'student';

  /** Asks first, then runs it; the password goes along when "ask for my password" is on. */
  const run = async (id: string, call: (password: string) => Promise<{ message?: string } | unknown>, ask?: Parameters<typeof confirm>[0]) => {
    let password = '';
    if (ask) {
      const a = await confirm({ ...ask, password: ask.password ?? !!s?.reauth });
      if (!a.ok) return;
      password = a.password;
    }
    setBusy(id);
    try {
      const r = (await call(password)) as { message?: string } | undefined;
      if (r?.message) toast.show(r.message);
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
      <SettingsPage title="Account & security" refreshing={q.loading && !!s} onRefresh={q.reload}>
        {!s ? (
          <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
        ) : (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            {/* the safety steps */}
            <View style={styles.checks}>
              <View style={styles.checksHead}>
                <Text style={styles.checksScore}>{s.score}<Text style={styles.checksOf}>/{s.total}</Text></Text>
                <Text style={styles.checksTitle}>{s.score === s.total ? 'Your account is well protected' : 'Make your account safer'}</Text>
              </View>
              {s.checks.map((c) => (
                <View key={c.key} style={styles.check} accessible accessibilityLabel={`${c.label}${c.ok ? ', done' : ''}`}>
                  <View style={[styles.checkMark, c.ok ? styles.checkOk : styles.checkTodo]}>
                    {c.ok ? <Icon name="check" size={13} color="#fff" stroke={3} /> : null}
                  </View>
                  <Text style={[styles.checkText, !c.ok && { color: palette.ink, fontFamily: font.textSemi }]}>{c.label}</Text>
                </View>
              ))}
            </View>

            <Group title="Signing in">
              <NavRow
                testID="row-password"
                icon="key"
                color={palette.amber}
                title={s.password.has ? 'Change password' : 'Set a password'}
                value={s.password.set_at ? `Changed ${whenLower(s.password.set_at)}` : s.password.has ? 'Your other devices are signed out when you change it' : 'You sign in with Google'}
                onPress={() => setSheet('password')}
              />
              <NavRow testID="row-email" icon="mail" color={palette.blue} title="Sign-in email" value={s.details.email} onPress={() => setSheet('email')} />
              <ToggleRow
                title="Sign-in alerts"
                desc="Get a notification when your account is used on a new device."
                value={(s as Security & { alerts: boolean }).alerts}
                onChange={(on) => run('alerts', () => api.old('/api/settings', { method: 'POST', body: { account: { loginNotifications: on } } }))}
              />
              <ToggleRow
                title="Ask for my password before big changes"
                desc="Changing your email, adding a backup email or deactivating your account will ask for your password first."
                value={s.reauth}
                onChange={(on) =>
                  run(
                    'reauth',
                    (password) => api.old('/api/account/reauth', { method: 'POST', body: { on, password } }),
                    on ? undefined : { title: 'Stop asking for your password?', message: 'Type your password to turn this off.', confirm: 'Turn off', password: true },
                  )
                }
              />
            </Group>

            <Group
              title="Backup email"
              footer={s.mail_ready ? 'If you lose access to your main email, we can help you back in through this one.' : "Eschool can't send emails right now, so a backup email can't be added at the moment."}
            >
              {s.backup.verified ? (
                <View style={styles.rowLine}>
                  <Icon name="checkCircle" size={20} color={palette.teal} />
                  <Text style={[styles.lineText, { flex: 1 }]} numberOfLines={1}>{s.backup.email}</Text>
                  <SmallButton
                    title="Remove"
                    danger
                    busy={busy === 'backup-off'}
                    onPress={() => run('backup-off', () => api.old('/api/account/backup-email', { method: 'DELETE' }), { title: 'Remove your backup email?', message: s.backup.email, confirm: 'Remove', danger: true, password: false })}
                  />
                </View>
              ) : s.backup.pending ? (
                <NavRow icon="mail" color={palette.amber} title="Type the code we emailed" value={`Sent to ${s.backup.email}`} onPress={() => setSheet('code')} />
              ) : (
                <NavRow icon="mail" color={palette.inkSoft} title="Add a backup email" value="A second email you can use to get back in" onPress={() => (s.mail_ready ? setSheet('backup') : toast.show("We can't send emails right now. Please try again later.", true))} />
              )}
            </Group>

            <Group
              title={`Where you're signed in · ${s.devices.length}`}
              footer={
                s.devices.some((d) => !d.this) ? (
                  <View style={{ marginTop: 10, alignItems: 'flex-start' }}>
                    <SmallButton
                      title="Sign out all other devices"
                      icon="logout"
                      danger
                      busy={busy === 'others'}
                      onPress={() => run('others', () => api.old('/api/account/devices/signout-others', { method: 'POST' }), { title: 'Sign out your other devices?', message: 'Every other phone and computer is signed out. This one stays signed in.', confirm: 'Sign them out', danger: true, password: false })}
                    />
                  </View>
                ) : undefined
              }
            >
              {s.devices.map((d) => (
                <View key={d.id} style={styles.device} testID={d.this ? 'device-this' : 'device'}>
                  <View style={[styles.deviceIcon, d.this && { backgroundColor: palette.blueSoft }]}>
                    <Icon name={deviceIcon(d.kind)} size={20} color={d.this ? palette.blue : palette.inkSoft} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={styles.lineText} numberOfLines={1}>{d.label}</Text>
                      {d.this ? <Tag text="This device" /> : d.forgotten ? <Tag text="Not used lately" warn /> : null}
                    </View>
                    <Text style={styles.meta}>
                      {d.this ? 'Active now' : `Last active ${whenLower(d.last_seen)}`} · signed in {whenLower(d.created_at)}{d.google ? ' with Google' : ''}
                    </Text>
                  </View>
                  {d.this ? null : (
                    <SmallButton
                      title="Sign out"
                      busy={busy === `dev${d.id}`}
                      onPress={() => run(`dev${d.id}`, () => api.old(`/api/account/devices/${d.id}/signout`, { method: 'POST' }))}
                    />
                  )}
                </View>
              ))}
            </Group>

            <Group title="Recent activity">
              {s.events.length ? (
                s.events.map((e, i) => {
                  const t = eventText(e);
                  return (
                    <View key={i} style={styles.event}>
                      <View style={[styles.eventDot, t.warn && { backgroundColor: palette.amber }]} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <Text style={styles.eventText}>{t.text}</Text>
                          {t.tag ? <Tag text={t.tag} warn={t.warn} /> : null}
                        </View>
                        <Text style={styles.meta}>{when(e.at)}</Text>
                      </View>
                    </View>
                  );
                })
              ) : (
                <Text style={[styles.meta, { padding: 16 }]}>Sign-ins and changes to your account will show here.</Text>
              )}
            </Group>

            <Group title="Account details">
              <InfoRow label="Eschool ID" value={s.details.eschool_id} />
              <InfoRow label="Account type" value={s.details.role} />
              {s.details.joined ? <InfoRow label="Joined" value={new Date(s.details.joined).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} /> : null}
              <InfoRow label="Signs in with" value={s.details.signs_in} />
              <InfoRow label="Plan" value={s.details.plan} />
            </Group>

            <Group title="Leave" footer={learner ? 'To close a learner account for good, send a ticket in Help & Support. We confirm it with your linked parent first.' : undefined}>
              <NavRow
                icon="logout"
                color={palette.inkSoft}
                title="Sign out on every device"
                value="Including this one"
                chevron={false}
                onPress={async () => {
                  const a = await confirm({ title: 'Sign out everywhere?', message: 'Every phone and computer, this one too, is signed out.', confirm: 'Sign out everywhere', danger: true });
                  if (a.ok) await signOutEverywhere();
                }}
              />
              <NavRow
                testID="row-deactivate"
                icon="xCircle"
                title="Deactivate my account"
                value="Hidden until you sign in again"
                danger
                chevron={false}
                onPress={() =>
                  run('deactivate', (password) => api.old('/api/account/deactivate', { method: 'POST', body: { password } }), {
                    title: 'Deactivate your account?',
                    message: 'You are signed out everywhere and your profile is hidden. Sign in again any time to bring it back, with all your progress.',
                    confirm: 'Deactivate',
                    danger: true,
                  })
                }
              />
            </Group>
          </Animated.View>
        )}
      </SettingsPage>

      <PasswordSheet
        open={sheet === 'password'}
        hasPassword={!!s?.password.has}
        onClose={() => setSheet(null)}
        onDone={(m) => {
          setSheet(null);
          toast.show(m);
          q.reload();
        }}
      />
      <EmailSheet
        open={sheet === 'email'}
        current={s?.details.email ?? ''}
        needsPassword={!!s?.reauth}
        onClose={() => setSheet(null)}
        onDone={async (m) => {
          setSheet(null);
          toast.show(m);
          await reloadUser().catch(() => {});
          q.reload();
        }}
      />
      <BackupSheet
        open={sheet === 'backup' || sheet === 'code'}
        step={sheet === 'code' ? 'code' : 'email'}
        needsPassword={!!s?.reauth}
        onCodeStep={() => setSheet('code')}
        onClose={() => {
          setSheet(null);
          q.reload();
        }}
        onDone={(m) => {
          setSheet(null);
          toast.show(m);
          q.reload();
        }}
      />
      {confirmSheet}
      {toast.element}
    </>
  );
}

function Tag({ text, warn }: { text: string; warn?: boolean }) {
  return (
    <View style={[styles.tag, warn && { backgroundColor: bgc('#FDF4DF') }]}>
      <Text style={[styles.tagText, warn && { color: fgc('#8A5A0B') }]}>{text}</Text>
    </View>
  );
}

function SheetButton({ title, onPress, busy, disabled }: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled }}
      style={({ pressed }) => [styles.sheetBtn, (busy || disabled) && { opacity: 0.45 }, pressed && { opacity: 0.88 }]}
    >
      <Text style={styles.sheetBtnText}>{busy ? 'One moment…' : title}</Text>
    </Pressable>
  );
}

function PasswordSheet({ open, hasPassword, onClose, onDone }: { open: boolean; hasPassword: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const { api } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checks = passwordChecks(next);
  const mismatch = !!again && again !== next;
  const close = () => {
    setCurrent('');
    setNext('');
    setAgain('');
    setError(null);
    onClose();
  };
  return (
    <Sheet visible={open} onClose={close} title={hasPassword ? 'Change password' : 'Set a password'}>
      {hasPassword ? (
        <FormField label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" textContentType="password" />
      ) : null}
      <FormField label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <View style={styles.pwChecks}>
        {checks.map((c) => (
          <View key={c.label} style={styles.pwCheck}>
            <Icon name={c.ok ? 'checkCircle' : 'xCircle'} size={15} color={c.ok ? palette.teal : palette.inkFaint} />
            <Text style={[styles.meta, { marginTop: 0 }, c.ok && { color: palette.teal }]}>{c.label}</Text>
          </View>
        ))}
      </View>
      <FormField label="New password again" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" error={mismatch ? 'The two passwords are not the same.' : error} />
      <Text style={[styles.meta, { marginBottom: 14, marginTop: -4 }]}>Your other devices will be signed out. This phone stays signed in.</Text>
      <SheetButton
        title="Save new password"
        busy={busy}
        disabled={!next || mismatch || !again || (hasPassword && !current)}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await api.old<{ message: string }>('/api/account/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
            setCurrent('');
            setNext('');
            setAgain('');
            onDone(r.message);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Please try again.');
          } finally {
            setBusy(false);
          }
        }}
      />
    </Sheet>
  );
}

function EmailSheet({ open, current, needsPassword, onClose, onDone }: { open: boolean; current: string; needsPassword: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const { api } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      visible={open}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title="Sign-in email"
    >
      <Text style={[type.small, { marginBottom: 14 }]}>You sign in with {current}. We’ll let that address know if you change it.</Text>
      <FormField label="New email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={error} />
      {needsPassword ? <FormField label="Your password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" /> : null}
      <SheetButton
        title="Change email"
        busy={busy}
        disabled={!email || (needsPassword && !password)}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await api.old<{ message: string }>('/api/account/change-email', { method: 'POST', body: { email: email.trim(), password } });
            setEmail('');
            setPassword('');
            onDone(r.message);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Please try again.');
          } finally {
            setBusy(false);
          }
        }}
      />
    </Sheet>
  );
}

function BackupSheet({ open, step, needsPassword, onCodeStep, onClose, onDone }: {
  open: boolean;
  step: 'email' | 'code';
  needsPassword: boolean;
  onCodeStep: () => void;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const { api } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      visible={open}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={step === 'code' ? 'Type your code' : 'Add a backup email'}
    >
      {step === 'email' ? (
        <>
          <FormField label="Backup email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={error} hint="Use a different email from the one you sign in with." />
          {needsPassword ? <FormField label="Your password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" /> : null}
          <SheetButton
            title="Send me a code"
            busy={busy}
            disabled={!email || (needsPassword && !password)}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                const r = await api.old<{ message: string }>('/api/account/backup-email', { method: 'POST', body: { email: email.trim(), password } });
                setNote(r.message);
                setPassword('');
                onCodeStep();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Please try again.');
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      ) : (
        <>
          <Text style={[type.small, { marginBottom: 14 }]}>{note ?? 'We emailed you a 6-digit code. It works for 15 minutes.'}</Text>
          <FormField label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" error={error} />
          <SheetButton
            title="Confirm"
            busy={busy}
            disabled={code.length !== 6}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                const r = await api.old<{ message: string }>('/api/account/backup-email', { method: 'POST', body: { code } });
                setCode('');
                onDone(r.message);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Please try again.');
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  checks: { padding: 18, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', gap: 10 },
  checksHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  checksScore: { fontFamily: font.display, fontSize: 36, lineHeight: 40, color: palette.blueInk },
  checksOf: { fontFamily: font.display, fontSize: 20, color: palette.inkFaint },
  checksTitle: { flex: 1, fontFamily: font.textBold, fontSize: 16, lineHeight: 21, color: palette.ink },
  check: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  checkMark: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  checkOk: { backgroundColor: palette.teal },
  checkTodo: { borderWidth: 2, borderColor: palette.amber, borderStyle: 'dashed' },
  checkText: { fontFamily: font.textMedium, fontSize: 14.5, color: palette.inkMuted, flex: 1 },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  lineText: { fontFamily: font.textSemi, fontSize: 15, color: palette.ink, flexShrink: 1 },
  device: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  deviceIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  meta: { fontFamily: font.text, fontSize: 12.5, lineHeight: 17, color: palette.inkMuted, marginTop: 2 },
  tag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: palette.blueSoft },
  tagText: { fontFamily: font.textBold, fontSize: 11, color: palette.blue, letterSpacing: 0.2 },
  event: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  eventDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.blue, marginTop: 6 },
  eventText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink, flexShrink: 1 },
  pwChecks: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: -6, marginBottom: 14 },
  pwCheck: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sheetBtn: { height: 54, borderRadius: radii.button, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  sheetBtnText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
});
