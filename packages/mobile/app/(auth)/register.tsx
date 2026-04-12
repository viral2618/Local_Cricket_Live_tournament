import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { register } from '@/lib/api';

type Role = 'viewer' | 'admin';

export default function RegisterScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [role, setRole] = useState<Role>('viewer');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!email || !password) return Alert.alert('Error', 'Fill in all fields');
    if (password.length < 8) return Alert.alert('Error', 'Password must be at least 8 characters');
    if (!/[A-Z]/.test(password)) return Alert.alert('Error', 'Password needs an uppercase letter');
    if (!/[0-9]/.test(password)) return Alert.alert('Error', 'Password needs a number');
    setLoading(true);
    try {
      await register(email.trim().toLowerCase(), password, role);
      Alert.alert('Account Created', 'Check your email to verify your account before logging in.', [
        { text: 'Go to Login', onPress: () => router.replace('/(auth)/login') },
      ]);
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Registration failed';
      Alert.alert('Error', typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor="#0f172a" />
      <ScrollView contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled">

        <View style={s.logoWrap}>
          <Ionicons name="trophy" size={38} color="#22c55e" />
        </View>
        <Text style={s.title}>Create Account</Text>
        <Text style={s.subtitle}>Join Cricket Live</Text>

        {/* Role selector */}
        <View style={s.roleSection}>
          <Text style={s.label}>Account Type</Text>
          <View style={s.roleRow}>
            <TouchableOpacity style={[s.roleBtn, role === 'viewer' && s.roleBtnActive]} onPress={() => setRole('viewer')}>
              <Ionicons name="person-outline" size={26} color={role === 'viewer' ? '#22c55e' : '#475569'} />
              <Text style={[s.roleText, role === 'viewer' && s.roleTextActive]}>User</Text>
              <Text style={s.roleDesc}>Watch matches & chat</Text>
            </TouchableOpacity>

            <TouchableOpacity style={[s.roleBtn, role === 'admin' && s.roleBtnAdmin]} onPress={() => setRole('admin')}>
              <Ionicons name="shield-outline" size={26} color={role === 'admin' ? '#f59e0b' : '#475569'} />
              <Text style={[s.roleText, role === 'admin' && s.roleTextAdmin]}>Admin</Text>
              <Text style={s.roleDesc}>Manage matches</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Email */}
        <View style={s.inputWrap}>
          <Text style={s.label}>Email</Text>
          <View style={s.inputRow}>
            <Ionicons name="mail-outline" size={18} color="#475569" style={s.inputIcon} />
            <TextInput
              style={s.input}
              placeholder="you@example.com"
              placeholderTextColor="#475569"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>
        </View>

        {/* Password */}
        <View style={s.inputWrap}>
          <Text style={s.label}>Password</Text>
          <View style={s.inputRow}>
            <Ionicons name="lock-closed-outline" size={18} color="#475569" style={s.inputIcon} />
            <TextInput
              style={s.input}
              placeholder="Min 8 chars, 1 uppercase, 1 number"
              placeholderTextColor="#475569"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPass}
            />
            <TouchableOpacity onPress={() => setShowPass(!showPass)} style={s.eyeBtn}>
              <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={20} color="#475569" />
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={[s.btn, role === 'admin' && s.btnAdmin, loading && s.btnDisabled]}
          onPress={handleRegister}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="#0f172a" /> : <Text style={s.btnText}>Create Account</Text>}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push('/(auth)/login')}>
          <Text style={s.link}>Already have an account? <Text style={s.linkBold}>Login</Text></Text>
        </TouchableOpacity>

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  inner: { alignItems: 'center', padding: 24, gap: 14, flexGrow: 1, justifyContent: 'center' },
  logoWrap: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#1e293b', borderWidth: 2, borderColor: '#22c55e', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#f8fafc', fontSize: 28, fontWeight: '800' },
  subtitle: { color: '#64748b', fontSize: 14 },
  roleSection: { width: '100%', gap: 8 },
  label: { color: '#94a3b8', fontSize: 13, fontWeight: '600', marginLeft: 2 },
  roleRow: { flexDirection: 'row', gap: 10 },
  roleBtn: { flex: 1, backgroundColor: '#1e293b', borderRadius: 12, padding: 14, alignItems: 'center', gap: 4, borderWidth: 1.5, borderColor: '#334155' },
  roleBtnActive: { borderColor: '#22c55e', backgroundColor: '#052e16' },
  roleBtnAdmin: { borderColor: '#f59e0b', backgroundColor: '#1c1007' },
  roleText: { color: '#64748b', fontSize: 14, fontWeight: '700' },
  roleTextActive: { color: '#22c55e' },
  roleTextAdmin: { color: '#f59e0b' },
  roleDesc: { color: '#475569', fontSize: 11, textAlign: 'center' },
  inputWrap: { width: '100%', gap: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1e293b', borderRadius: 10, borderWidth: 1, borderColor: '#334155', paddingHorizontal: 12 },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, color: '#f8fafc', paddingVertical: 14, fontSize: 15 },
  eyeBtn: { padding: 4 },
  btn: { width: '100%', backgroundColor: '#22c55e', borderRadius: 12, padding: 15, alignItems: 'center' },
  btnAdmin: { backgroundColor: '#f59e0b' },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#0f172a', fontWeight: '800', fontSize: 16 },
  link: { color: '#64748b', fontSize: 14 },
  linkBold: { color: '#22c55e', fontWeight: '700' },
});
