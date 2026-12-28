import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { AskSheet, Chips, Empty, Head, Kpi, KpiGrid, Loading, Problem, Row, SearchBox, Tag, s as a, type Ask } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { SettingsPage, useToast } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { bytes, day, num, useAdmin, useAdminSend } from '@/lib/admin';
import { API_URL } from '@/lib/config';
import { useSession } from '@/lib/session';

type Res = {
  id: number; title: string; description: string; category: string; subject: string; grade: string; file_category: string; ext: string; size: number;
  privacy: 'public' | 'private'; views: number; downloads: number; likes: number; saves: number; uploaded: string; by: string; announced: boolean; url: string;
};
type List = { items: Res[]; total: number; page: number; pages: number };
type Overview = {
  totals: { resources: number; public: number; private: number; views: number; downloads: number; likes: number; saves: number; storage: number; video_storage: number; learners: number };
  period: { new: number; reached: number; views: number[]; downloads: number[] };
  attention: { missing: number; nocover: number; nodesc: number; private: number; unseen: number };
  top_views: { id: number; title: string; views: number }[];
};
const SUBJECTS: { key: string; label: string }[] = [
  { key: 'mathematics', label: 'Mathematics' }, { key: 'science', label: 'Science' }, { key: 'programming', label: 'Physics' }, { key: 'arts', label: 'Chemistry' },
  { key: 'business', label: 'Business' }, { key: 'languages', label: 'Languages' }, { key: 'general', label: 'General' },
];
const GRADES = Array.from({ length: 11 }, (_, i) => ({ value: `grade-${i + 1}`, label: `Grade ${i + 1}` }));
const KIND_ICON: Record<string, IconName> = { video: 'video', audio: 'headphones', image: 'image', pdf: 'fileText', doc: 'fileText', presentation: 'layers', spreadsheet: 'grid', code: 'code', zip: 'file', other: 'file' };

/**
 * Resources (the old /admin_resources): learning resources only Eschool adds. The numbers (views, downloads, likes,
 * saves, storage) and what needs attention, then every resource with search and filters; edit one (title,
 * description, subject, grade, public or private), see its numbers, delete it; choose several to make public or
 * private, delete, or tell learners about; and add a new one from the phone.
 */
export default function AdminResources({ tab: asTab }: { tab?: boolean } = {}) {
  const { freshToken } = useSession();
  const ov = useAdmin<Overview>('/api/admin/resources/overview?days=30');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [privacy, setPrivacy] = useState('');
  const [attention, setAttention] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<number[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [uploading, setUploading] = useState(false);
  const send = useAdminSend();
  const toast = useToast();
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const p = new URLSearchParams({ page: String(page) });
  if (query) p.set('q', query);
  if (subject) p.set('category', subject);
  if (privacy) p.set('privacy', privacy);
  if (attention) p.set('attention', attention);
  const list = useAdmin<List>(`/api/admin/resources/list?${p}`);
  const t = ov.data?.totals;
  const att = ov.data?.attention;
  const done = async (text: string) => {
    toast.show(text);
    setPicked([]);
    await Promise.all([list.load(), ov.load()]);
  };

  const bulk = (action: 'public' | 'private' | 'delete') =>
    setAsk({
      title: action === 'delete' ? `Delete ${picked.length} ${picked.length === 1 ? 'resource' : 'resources'}?` : `Make ${picked.length} ${action}?`,
      message: action === 'delete' ? 'The files and their numbers are removed for good.' : action === 'private' ? 'Learners stop seeing them.' : 'Learners can find them.',
      confirm: action === 'delete' ? 'Delete' : 'Yes',
      danger: action === 'delete',
      run: async () => {
        await send('/api/admin/resources/bulk', { ids: picked, action });
        await done(action === 'delete' ? 'Deleted.' : `Now ${action}.`);
      },
    });
  const announce = () =>
    setAsk({
      title: `Tell learners about ${picked.length} ${picked.length === 1 ? 'resource' : 'resources'}?`,
      message: 'Learners get a notification about the new resources.',
      confirm: 'Tell learners',
      run: async () => {
        await send('/api/admin/resources/announce', { ids: picked, notify: true });
        await done('Learners have been told.');
      },
    });
  const edit = (r: Res) =>
    setAsk({
      title: 'Edit resource',
      fields: [
        { key: 'title', kind: 'text', label: 'Title', value: r.title, required: true, max: 150 },
        { key: 'description', kind: 'multiline', label: 'Description', value: r.description, max: 2000 },
        { key: 'category', kind: 'choice', label: 'Subject', value: r.category, options: SUBJECTS.map((s) => ({ value: s.key, label: s.label })) },
        { key: 'difficulty', kind: 'choice', label: 'Grade', value: r.grade || 'grade-1', options: GRADES },
        { key: 'privacy', kind: 'choice', label: 'Who can see it', value: r.privacy, options: [{ value: 'public', label: 'Learners' }, { value: 'private', label: 'Only admins' }] },
      ],
      confirm: 'Save',
      run: async (v) => {
        await send(`/api/resources/${r.id}`, { title: v.title.trim(), description: v.description?.trim() ?? '', category: v.category, difficulty: v.difficulty, privacy: v.privacy }, 'PATCH');
        await done('Saved.');
      },
    });
  const remove = (r: Res) =>
    setAsk({
      title: `Delete “${r.title}”?`,
      message: 'The file and its numbers are removed for good.',
      confirm: 'Delete',
      danger: true,
      run: async () => {
        await send(`/api/resources/${r.id}`, undefined, 'DELETE');
        await done('Deleted.');
      },
    });

  const upload = async () => {
    const pick = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (pick.canceled || !pick.assets?.[0]) return;
    const f = pick.assets[0];
    setAsk({
      title: 'Add a resource',
      message: `${f.name} · ${bytes(f.size ?? 0)}`,
      fields: [
        { key: 'title', kind: 'text', label: 'Title', value: f.name.replace(/\.[^.]+$/, ''), required: true, max: 150 },
        { key: 'description', kind: 'multiline', label: 'Description', max: 2000 },
        { key: 'category', kind: 'choice', label: 'Subject', value: 'general', options: SUBJECTS.map((s) => ({ value: s.key, label: s.label })) },
        { key: 'difficulty', kind: 'choice', label: 'Grade', value: 'grade-1', options: GRADES },
        { key: 'privacy', kind: 'choice', label: 'Who can see it', value: 'public', options: [{ value: 'public', label: 'Learners' }, { value: 'private', label: 'Only admins' }] },
        { key: 'tell', kind: 'toggle', label: 'Tell learners about it', value: '' },
      ],
      confirm: 'Upload',
      run: async (v) => {
        setUploading(true);
        try {
          const form = new FormData();
          if (Platform.OS === 'web' && f.file) form.append('file', f.file, f.name);
          else form.append('file', { uri: f.uri, name: f.name, type: f.mimeType || 'application/octet-stream' } as unknown as Blob);
          form.append('title', v.title.trim());
          form.append('description', v.description?.trim() ?? '');
          form.append('category', v.category);
          form.append('difficulty', v.difficulty);
          form.append('privacy', v.privacy);
          const token = await freshToken();
          const r = await fetch(`${API_URL}/api/upload`, { method: 'POST', body: form, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-Requested-With': 'XMLHttpRequest' } });
          const d = (await r.json().catch(() => ({}))) as { success?: boolean; message?: string; resource?: { id: number } };
          if (!r.ok || !d.success) throw new Error(d.message || 'The file could not be uploaded.');
          if (v.tell === '1' && d.resource?.id) await send('/api/admin/resources/announce', { ids: [d.resource.id], notify: true });
          await done(v.tell === '1' ? 'Uploaded, and learners have been told.' : 'Uploaded.');
        } finally {
          setUploading(false);
        }
      },
    });
  };

  return (
    <SettingsPage title="Resources" back={!asTab} refreshing={ov.refreshing || list.refreshing} onRefresh={() => { void ov.refresh(); void list.refresh(); }}>
      {t ? (
        <KpiGrid>
          <Kpi label="Resources" value={num(t.resources)} sub={`${num(t.public)} for learners · ${num(t.private)} only admins`} />
          <Kpi label="Views" value={num(t.views)} sub={`${num(t.downloads)} downloads`} />
          <Kpi label="Liked and saved" value={num(t.likes + t.saves)} sub={`${num(t.likes)} likes · ${num(t.saves)} saves`} />
          <Kpi label="Storage" value={bytes(t.storage)} sub={`${bytes(t.video_storage)} of it videos`} />
        </KpiGrid>
      ) : ov.error ? <Problem text={ov.error} onRetry={() => void ov.load()} /> : <Loading />}
      {att && att.missing + att.nocover + att.nodesc + att.unseen > 0 ? (
        <>
          <Head title="Needs attention" />
          <View style={a.card}>
            {att.missing ? <Row first icon="alert" iconBg={palette.dangerSoft} title={`${att.missing} files are missing`} onPress={() => setAttention('missing')} /> : null}
            {att.nodesc ? <Row icon="fileText" iconBg={palette.butter} title={`${att.nodesc} have no description`} onPress={() => setAttention('nodesc')} /> : null}
            {att.nocover ? <Row icon="image" iconBg={palette.butter} title={`${att.nocover} videos have no cover picture`} onPress={() => setAttention('nocover')} /> : null}
            {att.unseen ? <Row icon="eye" iconBg={palette.sky} title={`${att.unseen} no one opened in 2 weeks`} onPress={() => setAttention('unseen')} /> : null}
          </View>
        </>
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, marginBottom: 10 }}>
        <Text style={a.headText}>All resources</Text>
        <PillButton testID="res-upload" label={uploading ? 'Uploading…' : 'Add a resource'} disabled={uploading} onPress={() => void upload()} />
      </View>
      <View style={{ gap: 10 }}>
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search title, description or file name" />
        <Chips value={subject} onChange={(v) => { setSubject(v); setPage(1); }} items={[{ key: '', label: 'Every subject' }, ...SUBJECTS]} />
        <Chips
          value={privacy || attention}
          onChange={(v) => {
            setPage(1);
            if (v === 'public' || v === 'private') { setPrivacy(v); setAttention(''); }
            else { setPrivacy(''); setAttention(v); }
          }}
          items={[{ key: '', label: 'All' }, { key: 'public', label: 'For learners' }, { key: 'private', label: 'Only admins' }, { key: 'nodesc', label: 'No description' }, { key: 'unseen', label: 'Not opened' }, { key: 'missing', label: 'File missing' }]}
        />
      </View>
      {picked.length ? (
        <View style={st.bulk}>
          <Text style={st.bulkText}>{picked.length} chosen</Text>
          <PillButton label="Tell learners" tone="soft" onPress={announce} />
          <PillButton label="Public" tone="quiet" onPress={() => bulk('public')} />
          <PillButton label="Private" tone="quiet" onPress={() => bulk('private')} />
          <PillButton label="Delete" tone="danger" onPress={() => bulk('delete')} />
          <PillButton label="Clear" tone="quiet" onPress={() => setPicked([])} />
        </View>
      ) : null}
      {list.error ? <Problem text={list.error} onRetry={() => void list.load()} /> : null}
      {!list.data && !list.error ? <Loading /> : null}
      {list.data ? (
        <View style={[a.card, { marginTop: 12 }]}>
          {list.data.items.length ? (
            list.data.items.map((r, i) => {
              const on = picked.includes(r.id);
              return (
                <View key={r.id} style={[{ padding: 14, gap: 8 }, i > 0 && a.rule]} testID={`res-${r.id}`}>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                    <Pressable
                      onPress={() => setPicked((x) => (on ? x.filter((y) => y !== r.id) : [...x, r.id]))}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`Choose ${r.title}`}
                      hitSlop={8}
                      style={[a.box, on && a.boxOn, { marginTop: 2 }]}
                    >
                      {on ? <Icon name="check" size={14} color="#fff" stroke={3} /> : null}
                    </Pressable>
                    <View style={[a.rowIcon, { backgroundColor: palette.sky }]}><Icon name={KIND_ICON[r.file_category] ?? 'file'} size={18} color={palette.inkSoft} /></View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={a.rowTitle}>{r.title}</Text>
                      <Text style={a.muted}>{r.subject}{r.grade ? ` · ${r.grade.replace('grade-', 'Grade ')}` : ''} · {r.ext.toUpperCase()} · {bytes(r.size)} · {day(r.uploaded)}</Text>
                      <Text style={a.muted}>{num(r.views)} views · {num(r.downloads)} downloads · {num(r.likes)} likes · {num(r.saves)} saves</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingLeft: 86 }}>
                    <Tag label={r.privacy === 'public' ? 'For learners' : 'Only admins'} tone={r.privacy === 'public' ? 'green' : 'grey'} />
                    {r.announced ? <Tag label="Learners told" tone="blue" /> : null}
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 86 }}>
                    <PillButton label="Edit" tone="quiet" onPress={() => edit(r)} />
                    <PillButton label="Delete" tone="danger" onPress={() => remove(r)} />
                  </View>
                </View>
              );
            })
          ) : (
            <Empty icon="book" text={query || subject || privacy || attention ? 'Nothing matches.' : 'No resources yet. Add the first one.'} />
          )}
        </View>
      ) : null}
      {list.data && list.data.pages > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 14 }}>
          <PillButton label="Back" tone="quiet" disabled={page <= 1} onPress={() => setPage((x) => x - 1)} />
          <Text style={a.muted}>Page {list.data.page} of {list.data.pages}</Text>
          <PillButton label="Next" tone="quiet" disabled={page >= list.data.pages} onPress={() => setPage((x) => x + 1)} />
        </View>
      ) : null}
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {toast.element}
    </SettingsPage>
  );
}

const st = StyleSheet.create({
  bulk: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: palette.blueSoft },
  bulkText: { fontFamily: font.textBold, fontSize: 14, color: palette.blueInk, marginRight: 4 },
});
