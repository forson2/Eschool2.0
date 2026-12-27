import type { ReactNode } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Avatar, Bar } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { Sheet } from '@/components/settings/kit';
import { font, palette, radii } from '@/constants/theme';
import { kindOf, plural, reportText, thousands, type DashChild } from '@/lib/parent';

/** A child's badge picture or initials. */
export function Kid({ c, size = 44 }: { c: { id: number; photo_url?: string | null; avatar_url?: string | null; initials?: string; first_name?: string; full_name?: string; name?: string }; size?: number }) {
  const name = c.full_name || c.name || c.first_name || '';
  const initials = c.initials || name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return <Avatar url={c.photo_url ?? c.avatar_url} initials={initials} id={c.id} size={size} />;
}

/** One child per chip, to pick whose details show (with an optional extra chip, like Compare). */
export function ChildChips<T extends { id: number; first_name: string }>({ kids, value, onChange, extra }: {
  kids: T[]; value: number | string; onChange: (v: number | string) => void; extra?: { key: string; label: string; icon?: IconName };
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {kids.map((k) => {
        const on = value === k.id;
        return (
          <Pressable
            key={k.id}
            onPress={() => {
              tap('select');
              onChange(k.id);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            aria-selected={on}
            style={[styles.chip, on && styles.chipOn]}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{k.first_name}</Text>
          </Pressable>
        );
      })}
      {extra ? (
        <Pressable
          onPress={() => {
            tap('select');
            onChange(extra.key);
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === extra.key }}
          aria-selected={value === extra.key}
          style={[styles.chip, value === extra.key && styles.chipOn]}
        >
          {extra.icon ? <Icon name={extra.icon} size={14} color={value === extra.key ? '#fff' : palette.inkSoft} /> : null}
          <Text style={[styles.chipText, value === extra.key && styles.chipTextOn]}>{extra.label}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

/** A number with its label, in a soft tile. */
export function Tile({ value, label, sub, children }: { value: string; label: string; sub?: string; bg?: string; children?: ReactNode }) {
  // one calm fill for every number tile, as the design kit has it (the old pastel colours are gone)
  return (
    <View style={[styles.tile, { backgroundColor: palette.fill }]} accessible accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ''}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {children}
        <Text style={styles.tileValue} numberOfLines={1}>{value}</Text>
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>{label}</Text>
      {sub ? <Text style={styles.tileSub} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

/**
 * One number under a child's name. When the child hasn't shared it, it shows a lock and "Hidden": never a blank or a zero.
 */
export function Stat({ value, label, hidden, hiddenWord = 'Hidden' }: { value: string; label: string; hidden?: boolean; hiddenWord?: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${hidden ? `${hiddenWord}, ${'your child keeps this private'}` : value}`}>
      {hidden ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="lock" size={14} color={palette.inkSoft} />
          <Text style={styles.statHidden} numberOfLines={1}>{hiddenWord}</Text>
        </View>
      ) : (
        <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      )}
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** The grade letter in a soft round chip, coloured by how good it is. */
export function GradeChip({ letter, title }: { letter: string; title?: string }) {
  const L = letter[0];
  const tone = L === 'A' ? [palette.mint, '#1F8A6A'] : L === 'B' ? [palette.sky, '#2F6FC2'] : L === 'C' ? [palette.butter, '#9A6A10'] : [palette.rose, '#C24A6E'];
  return (
    <View style={[styles.grade, { backgroundColor: tone[0] }]} accessibilityLabel={title ?? `Grade ${letter}`}>
      <Text style={[styles.gradeText, { color: tone[1] }]}>{letter}</Text>
    </View>
  );
}

/** The old dashboard's Report window: one child's numbers, courses, last 7 days and recent work, with Download. */
export function ReportSheet({ child, onClose }: { child: DashChild | null; onClose: () => void }) {
  const c = child;
  const { height } = useWindowDimensions();
  return (
    <Sheet visible={!!c} onClose={onClose} title="Report">
      {c ? (
        <ScrollView style={{ maxHeight: height * 0.72 }} contentContainerStyle={{ gap: 16, paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
          <View style={styles.reportHead}>
            <Kid c={c} size={52} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.reportName}>{c.full_name}</Text>
              <Text style={styles.reportSub}>
                {[c.grade, c.relationship ? `You: ${c.relationship}` : '', c.linked_since ? `Linked ${c.linked_since}` : ''].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
          {!c.has_data || !c.can_see_grades ? (
            <Text style={styles.note}>
              {c.can_see_grades
                ? `${c.first_name} hasn't passed a module test or quiz yet. Their report fills in the moment they do.`
                : `${c.first_name} hasn't shared grades and progress with you. They can turn it on in Settings > Privacy.`}
            </Text>
          ) : (
            <>
              <Text style={styles.reportH}>Overview</Text>
              <View style={styles.grid}>
                <Tile value={c.letter} label="Overall grade" sub={c.has_grade ? `${c.score_pct}%` : undefined} bg={palette.sky} />
                <Tile value={c.has_grade ? `${c.total_score} / ${c.total_possible}` : '-'} label="Total score" bg={palette.mint} />
                <Tile value={`${c.avg_progress}%`} label="Course progress" bg={palette.lilac} />
                <Tile value={c.rank ? `#${c.rank}` : '-'} label="Monthly rank" bg={palette.butter} />
                <Tile value={String(c.modules_completed)} label="Modules passed" />
                <Tile value={String(c.quizzes_passed)} label="Quizzes passed" />
                <Tile value={String(c.courses_completed)} label="Courses finished" />
                <Tile value={String(c.assessments)} label="Assessments" />
                <Tile value={String(c.quiz_streak)} label="Quiz streak" sub={plural(c.quiz_streak, 'day')} />
                <Tile value={thousands(c.ep_total)} label="Total EP" sub={`Level ${c.level}`} />
              </View>
              {c.prog?.courses.length ? (
                <>
                  <Text style={styles.reportH}>Courses</Text>
                  {c.prog.courses.map((co) => (
                    <View key={co.name} style={{ gap: 6 }}>
                      <View style={styles.courseTop}>
                        <Text style={styles.courseName} numberOfLines={1}>{co.name}</Text>
                        {co.grade ? <Text style={styles.courseGrade}>{co.grade} · {co.score}%</Text> : null}
                        <Text style={styles.coursePct}>{co.progress}%</Text>
                      </View>
                      <Bar value={co.progress} color={co.progress >= 100 ? palette.teal : palette.blue} />
                    </View>
                  ))}
                </>
              ) : null}
              {c.activity.length ? (
                <>
                  <Text style={styles.reportH}>Recent work</Text>
                  {c.activity.slice(0, 6).map((a, i) => {
                    const k = kindOf(a.kind);
                    return (
                      <View key={i} style={styles.act}>
                        <View style={[styles.actIcon, { backgroundColor: k.bg }]}>
                          <Icon name={k.icon} size={16} color={k.fg} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.actTitle} numberOfLines={1}>{a.text}</Text>
                          <Text style={styles.actMeta} numberOfLines={1}>{[a.sub, a.time_ago].filter(Boolean).join(' · ')}</Text>
                        </View>
                      </View>
                    );
                  })}
                </>
              ) : null}
              <Pressable
                onPress={() => {
                  tap('light');
                  void Share.share({ title: `${c.full_name}'s report`, message: reportText(c) });
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.download, pressed && { opacity: 0.85 }]}
              >
                <Icon name="download" size={17} color={palette.blue} />
                <Text style={styles.downloadText}>Download</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, minWidth: 0, gap: 2 },
  statValue: { fontFamily: font.display, fontSize: 18, lineHeight: 24, color: palette.ink },
  statHidden: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 24, color: palette.inkSoft },
  statLabel: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  chipOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  chipText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  chipTextOn: { color: '#fff' },
  tile: { width: '48%', flexGrow: 1, borderRadius: 16, padding: 12 },
  tileValue: { fontFamily: font.textHeavy, fontSize: 20, color: palette.ink },
  tileLabel: { fontFamily: font.textBold, fontSize: 12.5, color: palette.ink, marginTop: 2 },
  tileSub: { fontFamily: font.textMedium, fontSize: 11.5, color: palette.inkMuted, marginTop: 1 },
  grade: { minWidth: 34, height: 34, paddingHorizontal: 8, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  gradeText: { fontFamily: font.textHeavy, fontSize: 14 },
  reportHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reportName: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  reportSub: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted, marginTop: 2 },
  reportH: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.8, color: palette.inkMuted, textTransform: 'uppercase', marginBottom: -6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft, backgroundColor: palette.paper, padding: 14, borderRadius: 16 },
  courseTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  courseName: { flex: 1, fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  courseGrade: { fontFamily: font.textBold, fontSize: 12, color: palette.inkMuted },
  coursePct: { fontFamily: font.textBold, fontSize: 13, color: palette.ink, minWidth: 38, textAlign: 'right' },
  act: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  actTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  actMeta: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted },
  download: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: radii.button, backgroundColor: palette.blueSoft },
  downloadText: { fontFamily: font.textBold, fontSize: 15, color: palette.blue },
});
