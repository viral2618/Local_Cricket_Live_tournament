import { View, Text, TouchableOpacity, StyleSheet, Alert, StatusBar, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@/store/authStore';

export default function ProfileScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isAdmin = useAuthStore((s) => s.isAdmin);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: () => { logout(); router.replace('/(auth)/login'); } },
    ]);
  };

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content}>
      <StatusBar barStyle="light-content" backgroundColor="#1f1b18" />

      {/* Avatar section */}
      <View style={s.avatarSection}>
        <View style={s.avatarRing}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>{user?.username?.[0]?.toUpperCase() ?? '?'}</Text>
          </View>
        </View>
        <Text style={s.username}>{user?.username}</Text>
        <Text style={s.email}>{user?.email}</Text>
        <View style={[s.roleBadge, isAdmin() && s.roleBadgeAdmin]}>
          <Ionicons name={isAdmin() ? 'shield' : 'person'} size={12} color={isAdmin() ? '#4f8a5b' : '#8b8073'} />
          <Text style={[s.roleText, isAdmin() && s.roleTextAdmin]}>
            {isAdmin() ? 'ADMIN' : 'USER'}
          </Text>
        </View>
      </View>

      {/* Info cards */}
      <View style={s.infoSection}>
        <View style={s.infoCard}>
          <Text style={s.infoLabel}>Username</Text>
          <Text style={s.infoValue}>{user?.username}</Text>
        </View>
        <View style={s.divider} />
        <View style={s.infoCard}>
          <Text style={s.infoLabel}>Email</Text>
          <Text style={s.infoValue}>{user?.email}</Text>
        </View>
        <View style={s.divider} />
        <View style={s.infoCard}>
          <Text style={s.infoLabel}>Account Type</Text>
          <Text style={s.infoValue}>{user?.role?.charAt(0).toUpperCase()}{user?.role?.slice(1)}</Text>
        </View>
      </View>

      {/* Admin shortcut */}
      {isAdmin() && (
        <TouchableOpacity style={s.adminBtn} onPress={() => router.push('/(tabs)/admin')}>
          <Ionicons name="shield" size={22} color="#4f8a5b" />
          <View style={{ flex: 1 }}>
            <Text style={s.adminBtnTitle}>Admin Panel</Text>
            <Text style={s.adminBtnSub}>Manage matches & streams</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#4f8a5b" />
        </TouchableOpacity>
      )}

      {/* Logout */}
      <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
        <Text style={s.logoutText}>Logout</Text>
      </TouchableOpacity>

      <Text style={s.version}>Cricket Live v1.0.0</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1f1b18' },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  avatarSection: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  avatarRing: { width: 100, height: 100, borderRadius: 50, borderWidth: 2, borderColor: '#4f8a5b', padding: 3, marginBottom: 4 },
  avatar: { flex: 1, borderRadius: 50, backgroundColor: '#3a332d', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#4f8a5b', fontSize: 38, fontWeight: '800' },
  username: { color: '#f3ece0', fontSize: 22, fontWeight: '800' },
  email: { color: '#8b8073', fontSize: 14 },
  roleBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 20, backgroundColor: '#3a332d', borderWidth: 1, borderColor: '#4c4239' },
  roleBadgeAdmin: { borderColor: '#4f8a5b', backgroundColor: '#1c2a1f' },
  roleText: { color: '#8b8073', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  roleTextAdmin: { color: '#4f8a5b' },
  infoSection: { backgroundColor: '#3a332d', borderRadius: 16, borderWidth: 1, borderColor: '#4c4239', overflow: 'hidden' },
  infoCard: { paddingHorizontal: 16, paddingVertical: 14 },
  infoLabel: { color: '#8b8073', fontSize: 12, marginBottom: 3 },
  infoValue: { color: '#f3ece0', fontSize: 15, fontWeight: '600' },
  divider: { height: 1, backgroundColor: '#4c4239', marginHorizontal: 16 },
  adminBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#3a332d', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#4f8a5b', gap: 12 },
  adminBtnTitle: { color: '#f3ece0', fontSize: 15, fontWeight: '700' },
  adminBtnSub: { color: '#8b8073', fontSize: 12, marginTop: 2 },
  adminBtnArrow: { color: '#4f8a5b', fontSize: 24, marginLeft: 'auto' },
  logoutBtn: { backgroundColor: '#6d2020', borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: '#b23a27' },
  logoutText: { color: '#e8a09a', fontWeight: '800', fontSize: 16 },
  version: { color: '#4c4239', textAlign: 'center', fontSize: 12 },
});
