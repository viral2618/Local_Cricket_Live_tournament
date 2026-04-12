import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  ActivityIndicator, Alert, TextInput, Modal, ScrollView,
  RefreshControl, StatusBar, Dimensions, Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';

const { width: SW } = Dimensions.get('window');
const sp = (n: number) => Math.round((SW / 390) * n);

interface Match {
  id: string; title: string; venue: string; status: string;
  match_date: string; team_home: string; team_away: string;
}

const EMPTY_FORM = { title: '', team_home: '', team_away: '', venue: '', match_date: '', status: 'upcoming' };

const STATUS = {
  live:      { color: '#ef4444', bg: '#3f0808', border: '#ef444440', label: 'LIVE',      icon: 'radio'            as const },
  upcoming:  { color: '#f59e0b', bg: '#3f2008', border: '#f59e0b40', label: 'UPCOMING',  icon: 'calendar-outline' as const },
  completed: { color: '#64748b', bg: '#1e293b', border: '#64748b40', label: 'DONE',      icon: 'checkmark-circle' as const },
} as const;

const FIELDS: { key: keyof typeof EMPTY_FORM; label: string; placeholder: string; icon: any }[] = [
  { key: 'title',      label: 'Match Title',  placeholder: 'India vs Australia - T20',  icon: 'trophy-outline' },
  { key: 'team_home',  label: 'Home Team',    placeholder: 'India',                     icon: 'shield-outline' },
  { key: 'team_away',  label: 'Away Team',    placeholder: 'Australia',                 icon: 'shield-outline' },
  { key: 'venue',      label: 'Venue',        placeholder: 'Wankhede Stadium, Mumbai',  icon: 'location-outline' },
  { key: 'match_date', label: 'Date & Time',  placeholder: '2025-01-15T14:30:00',       icon: 'calendar-outline' },
];

function getTeamInitials(name?: string) {
  if (!name) return '?';
  const p = name.trim().split(' ');
  return p.length >= 2 ? (p[0][0] + p[p.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
}

const TEAM_COLORS = ['#22c55e','#3b82f6','#f59e0b','#ec4899','#8b5cf6','#06b6d4','#f97316','#10b981'];
function teamColor(name?: string) {
  if (!name) return TEAM_COLORS[0];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % TEAM_COLORS.length;
  return TEAM_COLORS[h];
}

function fmtDate(d: string) {
  try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return d; }
}

// ── Match Card ──────────────────────────────────────────────────────
function MatchCard({ match, onEdit, onDelete, onStatus }: {
  match: Match;
  onEdit: () => void;
  onDelete: () => void;
  onStatus: (s: string) => void;
}) {
  const st = STATUS[match.status as keyof typeof STATUS] ?? STATUS.completed;
  const homeC = teamColor(match.team_home);
  const awayC = teamColor(match.team_away);
  const isLive = match.status === 'live';

  return (
    <View style={[c.card, isLive && { borderColor: '#ef444430' }]}>
      {isLive && <View style={c.liveAccent} />}

      {/* Header */}
      <View style={c.cardHead}>
        <View style={{ flex: 1 }}>
          <Text style={c.cardTitle} numberOfLines={1}>{match.title}</Text>
          {!!match.venue && (
            <View style={c.venueRow}>
              <Ionicons name="location-outline" size={10} color="#475569" />
              <Text style={c.venueText} numberOfLines={1}>{match.venue}</Text>
            </View>
          )}
        </View>
        <View style={[c.statusPill, { backgroundColor: st.bg, borderColor: st.border }]}>
          <Ionicons name={st.icon} size={10} color={st.color} />
          <Text style={[c.statusPillText, { color: st.color }]}>{st.label}</Text>
        </View>
      </View>

      {/* Teams */}
      <View style={c.teamsRow}>
        <View style={c.teamSide}>
          <View style={[c.teamAvatar, { backgroundColor: homeC + '22', borderColor: homeC + '55' }]}>
            <Text style={[c.teamAvatarText, { color: homeC }]}>{getTeamInitials(match.team_home)}</Text>
          </View>
          <Text style={c.teamName} numberOfLines={1}>{match.team_home || '—'}</Text>
        </View>
        <View style={c.vsBox}>
          <Text style={c.vsText}>VS</Text>
        </View>
        <View style={[c.teamSide, { alignItems: 'flex-end' }]}>
          <View style={[c.teamAvatar, { backgroundColor: awayC + '22', borderColor: awayC + '55' }]}>
            <Text style={[c.teamAvatarText, { color: awayC }]}>{getTeamInitials(match.team_away)}</Text>
          </View>
          <Text style={[c.teamName, { textAlign: 'right' }]} numberOfLines={1}>{match.team_away || '—'}</Text>
        </View>
      </View>

      {/* Date */}
      <View style={c.dateRow}>
        <Ionicons name="time-outline" size={11} color="#334155" />
        <Text style={c.dateText}>{fmtDate(match.match_date)}</Text>
      </View>

      {/* Status switcher */}
      <View style={c.statusSwitcher}>
        {(['upcoming', 'live', 'completed'] as const).map(s => {
          const cfg = STATUS[s];
          const active = match.status === s;
          return (
            <TouchableOpacity
              key={s}
              onPress={() => onStatus(s)}
              style={[c.switchBtn, active && { backgroundColor: cfg.bg, borderColor: cfg.color }]}
              activeOpacity={0.75}
            >
              <Ionicons name={cfg.icon} size={11} color={active ? cfg.color : '#334155'} />
              <Text style={[c.switchBtnText, active && { color: cfg.color }]}>{cfg.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Actions */}
      <View style={c.actions}>
        <TouchableOpacity style={c.editBtn} onPress={onEdit} activeOpacity={0.8}>
          <Ionicons name="pencil" size={13} color="#93c5fd" />
          <Text style={c.editBtnText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity style={c.deleteBtn} onPress={onDelete} activeOpacity={0.8}>
          <Ionicons name="trash-outline" size={13} color="#fca5a5" />
          <Text style={c.deleteBtnText}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Main Screen ─────────────────────────────────────────────────────
export default function AdminScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const _hasHydrated = useAuthStore((s) => s._hasHydrated);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAdmin()) router.replace('/(tabs)');
  }, [_hasHydrated]);

  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editMatch, setEditMatch] = useState<Match | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const fetchMatches = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try { const { data } = await api.get('/api/matches'); setMatches(Array.isArray(data) ? data : []); }
    catch {} finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { fetchMatches(); }, []);

  const openCreate = () => { setEditMatch(null); setForm(EMPTY_FORM); setModalVisible(true); };
  const openEdit = (m: Match) => {
    setEditMatch(m);
    setForm({ title: m.title, team_home: m.team_home, team_away: m.team_away, venue: m.venue, match_date: m.match_date, status: m.status });
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!form.title || !form.team_home || !form.team_away || !form.venue || !form.match_date)
      return Alert.alert('Missing Fields', 'Saare fields fill karo');
    setSaving(true);
    try {
      editMatch ? await api.put(`/api/matches/${editMatch.id}`, form) : await api.post('/api/matches', form);
      setModalVisible(false);
      fetchMatches();
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.error || 'Save failed');
    } finally { setSaving(false); }
  };

  const handleDelete = (m: Match) => {
    Alert.alert('Delete Match', `"${m.title}" delete karna chahte ho?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try { await api.delete(`/api/matches/${m.id}`); fetchMatches(); }
        catch { Alert.alert('Error', 'Delete failed'); }
      }},
    ]);
  };

  const handleStatus = async (m: Match, status: string) => {
    try {
      await api.patch(`/api/matches/${m.id}/status`, { status });
      fetchMatches();
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.error || 'Status update failed');
    }
  };

  const live = matches.filter(m => m.status === 'live').length;
  const upcoming = matches.filter(m => m.status === 'upcoming').length;

  if (loading) return (
    <View style={[c.center, { backgroundColor: '#080f1e' }]}>
      <StatusBar barStyle="light-content" />
      <ActivityIndicator color="#22c55e" size="large" />
    </View>
  );

  return (
    <View style={[c.root, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor="#080f1e" />

      <FlatList
        data={matches}
        keyExtractor={m => m.id}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchMatches(true)} tintColor="#22c55e" colors={['#22c55e']} />}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        ListHeaderComponent={
          <>
            {/* Header */}
            <LinearGradient colors={['#080f1e', '#0b1525']} style={c.header}>
              <View>
                <Text style={c.headerTitle}>Admin Panel</Text>
                <Text style={c.headerSub}>{live > 0 ? `${live} live · ` : ''}{upcoming} upcoming · {matches.length} total</Text>
              </View>
              <TouchableOpacity style={c.newBtn} onPress={openCreate} activeOpacity={0.85}>
                <Ionicons name="add" size={18} color="#0f172a" />
                <Text style={c.newBtnText}>New Match</Text>
              </TouchableOpacity>
            </LinearGradient>

            {/* Stats */}
            <View style={c.statsRow}>
              {[
                { label: 'Live',     value: live,                                                    color: '#ef4444', icon: 'radio'            as const },
                { label: 'Upcoming', value: upcoming,                                                color: '#f59e0b', icon: 'calendar-outline' as const },
                { label: 'Done',     value: matches.filter(m => m.status === 'completed').length,    color: '#64748b', icon: 'checkmark-circle' as const },
                { label: 'Total',    value: matches.length,                                          color: '#22c55e', icon: 'trophy'           as const },
              ].map(st => (
                <View key={st.label} style={c.statCard}>
                  <Ionicons name={st.icon} size={sp(14)} color={st.color} />
                  <Text style={[c.statVal, { color: st.color }]}>{st.value}</Text>
                  <Text style={c.statLabel}>{st.label}</Text>
                </View>
              ))}
            </View>

            <View style={c.sectionHead}>
              <Text style={c.sectionTitle}>Matches</Text>
            </View>
          </>
        }
        ListEmptyComponent={
          <View style={c.empty}>
            <View style={c.emptyIcon}><Ionicons name="calendar-outline" size={36} color="#1e293b" /></View>
            <Text style={c.emptyTitle}>Koi match nahi</Text>
            <TouchableOpacity style={c.emptyBtn} onPress={openCreate}>
              <Text style={c.emptyBtnText}>+ Pehla match banao</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: sp(16), marginBottom: sp(12) }}>
            <MatchCard
              match={item}
              onEdit={() => openEdit(item)}
              onDelete={() => handleDelete(item)}
              onStatus={(s) => handleStatus(item, s)}
            />
          </View>
        )}
      />

      {/* Bottom Sheet Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent statusBarTranslucent>
        <View style={c.overlay}>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setModalVisible(false)} />
          <View style={[c.sheet, { paddingBottom: insets.bottom + 16 }]}>
            {/* Handle */}
            <View style={c.handle} />

            {/* Modal Header */}
            <View style={c.sheetHead}>
              <View>
                <Text style={c.sheetTitle}>{editMatch ? 'Match Edit Karo' : 'Naya Match'}</Text>
                <Text style={c.sheetSub}>{editMatch ? 'Details update karo' : 'Match ki details bharo'}</Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={c.closeBtn}>
                <Ionicons name="close" size={18} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              {FIELDS.map(f => (
                <View key={f.key} style={c.fieldWrap}>
                  <Text style={c.fieldLabel}>{f.label}</Text>
                  <View style={c.inputWrap}>
                    <Ionicons name={f.icon} size={15} color="#475569" style={{ marginLeft: 12 }} />
                    <TextInput
                      style={c.input}
                      value={form[f.key]}
                      onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                      placeholder={f.placeholder}
                      placeholderTextColor="#334155"
                      autoCapitalize="none"
                    />
                  </View>
                </View>
              ))}

              {/* Status picker */}
              <View style={c.fieldWrap}>
                <Text style={c.fieldLabel}>Status</Text>
                <View style={c.statusPicker}>
                  {(['upcoming', 'live', 'completed'] as const).map(s => {
                    const cfg = STATUS[s];
                    const active = form.status === s;
                    return (
                      <TouchableOpacity
                        key={s}
                        onPress={() => setForm(p => ({ ...p, status: s }))}
                        style={[c.pickerBtn, active && { backgroundColor: cfg.bg, borderColor: cfg.color }]}
                        activeOpacity={0.75}
                      >
                        <Ionicons name={cfg.icon} size={13} color={active ? cfg.color : '#475569'} />
                        <Text style={[c.pickerBtnText, active && { color: cfg.color }]}>{cfg.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            {/* Actions */}
            <View style={c.sheetActions}>
              <TouchableOpacity style={c.cancelBtn} onPress={() => setModalVisible(false)}>
                <Text style={c.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={c.saveBtn} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
                {saving
                  ? <ActivityIndicator color="#0f172a" size="small" />
                  : <>
                      <Ionicons name={editMatch ? 'checkmark' : 'add'} size={16} color="#0f172a" />
                      <Text style={c.saveBtnText}>{editMatch ? 'Save Changes' : 'Create Match'}</Text>
                    </>
                }
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const c = StyleSheet.create({
  root:           { flex: 1, backgroundColor: '#080f1e' },
  center:         { flex: 1, alignItems: 'center', justifyContent: 'center' },

  // Header
  header:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: sp(20), paddingTop: sp(14), paddingBottom: sp(18) },
  headerTitle:    { color: '#f8fafc', fontSize: sp(22), fontWeight: '800' },
  headerSub:      { color: '#475569', fontSize: sp(11), marginTop: 2 },
  newBtn:         { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#22c55e', borderRadius: sp(12), paddingHorizontal: sp(14), paddingVertical: sp(10) },
  newBtnText:     { color: '#0f172a', fontWeight: '800', fontSize: sp(13) },

  // Stats
  statsRow:       { flexDirection: 'row', gap: sp(8), paddingHorizontal: sp(16), marginBottom: sp(20) },
  statCard:       { flex: 1, backgroundColor: '#0f172a', borderRadius: sp(14), borderWidth: 1, borderColor: '#1e293b', paddingVertical: sp(12), alignItems: 'center', gap: sp(3) },
  statVal:        { fontSize: sp(18), fontWeight: '800' },
  statLabel:      { color: '#334155', fontSize: sp(9), fontWeight: '600' },

  // Section
  sectionHead:    { paddingHorizontal: sp(16), marginBottom: sp(12) },
  sectionTitle:   { color: '#f8fafc', fontSize: sp(15), fontWeight: '800' },

  // Card
  card:           { backgroundColor: '#0f172a', borderRadius: sp(18), borderWidth: 1, borderColor: '#1e293b', overflow: 'hidden', padding: sp(16), gap: sp(12) },
  liveAccent:     { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: '#ef4444' },
  cardHead:       { flexDirection: 'row', alignItems: 'flex-start', gap: sp(10) },
  cardTitle:      { color: '#f1f5f9', fontSize: sp(14), fontWeight: '700' },
  venueRow:       { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 },
  venueText:      { color: '#475569', fontSize: sp(10), flexShrink: 1 },
  statusPill:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: sp(8), paddingVertical: sp(4), borderRadius: 20, borderWidth: 1 },
  statusPillText: { fontSize: sp(9), fontWeight: '800', letterSpacing: 0.8 },

  // Teams
  teamsRow:       { flexDirection: 'row', alignItems: 'center' },
  teamSide:       { flex: 1, flexDirection: 'row', alignItems: 'center', gap: sp(8) },
  teamAvatar:     { width: sp(36), height: sp(36), borderRadius: sp(18), borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  teamAvatarText: { fontSize: sp(12), fontWeight: '900' },
  teamName:       { color: '#e2e8f0', fontSize: sp(12), fontWeight: '700', flexShrink: 1 },
  vsBox:          { width: sp(32), alignItems: 'center' },
  vsText:         { color: '#1e293b', fontSize: sp(10), fontWeight: '900', letterSpacing: 1 },

  // Date
  dateRow:        { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dateText:       { color: '#334155', fontSize: sp(10) },

  // Status switcher
  statusSwitcher: { flexDirection: 'row', gap: sp(6) },
  switchBtn:      { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: sp(7), borderRadius: sp(8), borderWidth: 1, borderColor: '#1e293b', backgroundColor: '#0f172a' },
  switchBtnText:  { fontSize: sp(9), fontWeight: '700', color: '#334155', letterSpacing: 0.5 },

  // Actions
  actions:        { flexDirection: 'row', gap: sp(8) },
  editBtn:        { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#1e3a5f', borderRadius: sp(10), paddingVertical: sp(10), borderWidth: 1, borderColor: '#1d4ed840' },
  editBtnText:    { color: '#93c5fd', fontSize: sp(12), fontWeight: '700' },
  deleteBtn:      { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#3f0808', borderRadius: sp(10), paddingVertical: sp(10), borderWidth: 1, borderColor: '#ef444430' },
  deleteBtnText:  { color: '#fca5a5', fontSize: sp(12), fontWeight: '700' },

  // Empty
  empty:          { alignItems: 'center', marginTop: 60, gap: 14 },
  emptyIcon:      { width: 80, height: 80, borderRadius: 24, backgroundColor: '#0f172a', borderWidth: 1, borderColor: '#1e293b', alignItems: 'center', justifyContent: 'center' },
  emptyTitle:     { color: '#334155', fontSize: sp(15), fontWeight: '700' },
  emptyBtn:       { backgroundColor: '#22c55e', borderRadius: sp(12), paddingHorizontal: sp(20), paddingVertical: sp(11) },
  emptyBtnText:   { color: '#0f172a', fontWeight: '800', fontSize: sp(13) },

  // Modal
  overlay:        { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  sheet:          { backgroundColor: '#0f172a', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: sp(20), paddingTop: 12, borderWidth: 1, borderColor: '#1e293b' },
  handle:         { width: 36, height: 4, borderRadius: 2, backgroundColor: '#1e293b', alignSelf: 'center', marginBottom: 16 },
  sheetHead:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: sp(20) },
  sheetTitle:     { color: '#f8fafc', fontSize: sp(18), fontWeight: '800' },
  sheetSub:       { color: '#475569', fontSize: sp(11), marginTop: 2 },
  closeBtn:       { width: 32, height: 32, borderRadius: 16, backgroundColor: '#1e293b', alignItems: 'center', justifyContent: 'center' },

  // Form
  fieldWrap:      { marginBottom: sp(14) },
  fieldLabel:     { color: '#64748b', fontSize: sp(11), fontWeight: '600', marginBottom: sp(6), letterSpacing: 0.3 },
  inputWrap:      { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1e293b', borderRadius: sp(12), borderWidth: 1, borderColor: '#334155' },
  input:          { flex: 1, color: '#f8fafc', fontSize: sp(13), paddingHorizontal: sp(10), paddingVertical: sp(12) },
  statusPicker:   { flexDirection: 'row', gap: sp(8) },
  pickerBtn:      { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: sp(10), borderRadius: sp(10), borderWidth: 1, borderColor: '#1e293b', backgroundColor: '#1e293b' },
  pickerBtnText:  { fontSize: sp(10), fontWeight: '700', color: '#475569' },

  // Sheet actions
  sheetActions:   { flexDirection: 'row', gap: sp(10), marginTop: sp(16) },
  cancelBtn:      { flex: 1, borderRadius: sp(12), paddingVertical: sp(13), alignItems: 'center', borderWidth: 1, borderColor: '#1e293b' },
  cancelBtnText:  { color: '#64748b', fontWeight: '700', fontSize: sp(14) },
  saveBtn:        { flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#22c55e', borderRadius: sp(12), paddingVertical: sp(13) },
  saveBtnText:    { color: '#0f172a', fontWeight: '800', fontSize: sp(14) },
});
