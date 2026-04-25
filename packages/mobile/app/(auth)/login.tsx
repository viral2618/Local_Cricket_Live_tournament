import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { login, register, api } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

type Tab = 'user' | 'admin';
type Mode = 'login' | 'signup';

export default function AuthScreen() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [tab, setTab] = useState<Tab>('user');
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const isAdmin = tab === 'admin';

  const passwordChecks = [password.length >= 8, /[A-Z]/.test(password), /[0-9]/.test(password)];
  const strengthCount = passwordChecks.filter(Boolean).length;
  const strengthColor = ['#ef4444', '#eab308', '#22c55e'][Math.min(strengthCount - 1, 2)] || '#334155';

  function switchTab(t: Tab) { setTab(t); setMode('login'); setError(''); setInfo(''); setEmail(''); setPassword(''); }
  function switchMode(m: Mode) { setMode(m); setError(''); setInfo(''); setEmail(''); setPassword(''); }

  const handleSubmit = async () => {
    setError(''); setInfo('');
    if (!email || !password) return setError('Fill in all fields');
    setLoading(true);
    try {
      if (mode === 'signup') {
        if (password.length < 8) { setError('Password must be at least 8 characters'); setLoading(false); return; }
        if (!/[A-Z]/.test(password)) { setError('Password needs an uppercase letter'); setLoading(false); return; }
        if (!/[0-9]/.test(password)) { setError('Password needs a number'); setLoading(false); return; }
        await register(email.trim().toLowerCase(), password, isAdmin ? 'admin' : 'viewer');
        setInfo('Account created! Check your email to verify.');
      } else {
        const { data } = await login(email.trim().toLowerCase(), password);
        if (isAdmin && data.user.role !== 'admin') { setError('You are not an admin.'); setLoading(false); return; }
        setAuth(data.token, data.user);
        router.replace('/(tabs)');
      }
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const data = err?.response?.data;
      const msg = typeof data?.error === 'string'
        ? data.error
        : err?.message === 'Network Error'
        ? 'Cannot connect to server. Check your internet.'
        : err?.message || 'Something went wrong';
      if (code === 'EMAIL_NOT_VERIFIED' || msg.toLowerCase().includes('verify')) {
        router.push({ pathname: '/(auth)/verify-email', params: { email: email.trim().toLowerCase() } });
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0f" />
      <ScrollView contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled">

        {/* Logo */}
        <View style={s.logoRow}>
          <View style={[s.logoBox, isAdmin && s.logoBoxAdmin]}>
            <Text style={s.logoEmoji}>{isAdmin ? '🛡' : '🏏'}</Text>
          </View>
          <Text style={s.logoText}>Gullycast</Text>
          {isAdmin && <View style={s.adminBadge}><Text style={s.adminBadgeText}>Admin</Text></View>}
        </View>

        {/* User / Admin toggle */}
        <View style={s.tabRow}>
          {(['user', 'admin'] as Tab[]).map((t) => (
            <TouchableOpacity
              key={t}
              style={[s.tabBtn, tab === t && (t === 'admin' ? s.tabBtnAdmin : s.tabBtnUser)]}
              onPress={() => switchTab(t)}
            >
              <Ionicons
                name={t === 'user' ? 'person-outline' : 'shield-outline'}
                size={14}
                color={tab === t ? (t === 'admin' ? '#0a0a0f' : '#fff') : '#71717a'}
              />
              <Text style={[s.tabText, tab === t && (t === 'admin' ? s.tabTextAdmin : s.tabTextUser)]}>
                {t === 'user' ? 'User' : 'Admin'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Header */}
        <View style={{ gap: 4 }}>
          <Text style={s.title}>
            {isAdmin ? (mode === 'login' ? 'Admin Sign In' : 'Create Admin Account') : (mode === 'login' ? 'Welcome back 👋' : 'Create account 🚀')}
          </Text>
          <Text style={s.subtitle}>
            {isAdmin ? (mode === 'login' ? 'Access your admin dashboard' : 'Register a new admin account') : (mode === 'login' ? 'Sign in to watch live cricket' : 'Join thousands of cricket fans')}
          </Text>
        </View>

        {/* Login / Signup toggle */}
        <View style={s.modeRow}>
          {(['login', 'signup'] as Mode[]).map((m) => (
            <TouchableOpacity
              key={m}
              style={[s.modeBtn, mode === m && (isAdmin ? s.modeBtnAdmin : s.modeBtnUser)]}
              onPress={() => switchMode(m)}
            >
              <Text style={[s.modeBtnText, mode === m && (isAdmin ? s.modeBtnTextAdmin : s.modeBtnTextUser)]}>
                {m === 'login' ? 'Sign In' : 'Sign Up'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Admin warning */}
        {isAdmin && (
          <View style={s.adminWarn}>
            <Ionicons name="shield-outline" size={14} color="#eab308" />
            <Text style={s.adminWarnText}>Restricted area — admin credentials only</Text>
          </View>
        )}

        {/* Error / Info */}
        {!!error && (
          <View style={s.alertError}>
            <Ionicons name="alert-circle-outline" size={16} color="#f87171" />
            <Text style={s.alertErrorText}>{error}</Text>
          </View>
        )}
        {!!info && (
          <View style={s.alertInfo}>
            <Ionicons name="checkmark-circle-outline" size={16} color="#4ade80" />
            <Text style={s.alertInfoText}>{info}</Text>
          </View>
        )}

        {/* Email */}
        <View style={s.inputWrap}>
          <Text style={s.label}>Email address</Text>
          <View style={s.inputRow}>
            <Ionicons name="mail-outline" size={16} color="#52525b" style={s.inputIcon} />
            <TextInput
              style={s.input}
              placeholder="you@example.com"
              placeholderTextColor="#52525b"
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
            <Ionicons name="lock-closed-outline" size={16} color="#52525b" style={s.inputIcon} />
            <TextInput
              style={s.input}
              placeholder={mode === 'signup' ? 'Min 8 chars, 1 uppercase, 1 number' : '••••••••'}
              placeholderTextColor="#52525b"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPass}
            />
            <TouchableOpacity onPress={() => setShowPass(!showPass)} style={s.eyeBtn}>
              <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={18} color="#52525b" />
            </TouchableOpacity>
          </View>

          {/* Password strength */}
          {mode === 'signup' && password.length > 0 && (
            <View style={{ gap: 6, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {passwordChecks.map((ok, i) => (
                  <View key={i} style={[s.strengthBar, { backgroundColor: ok ? strengthColor : '#27272a' }]} />
                ))}
              </View>
              <Text style={[s.strengthText, { color: strengthColor }]}>
                {strengthCount === 0 && 'Too weak'}
                {strengthCount === 1 && 'Weak — add uppercase & number'}
                {strengthCount === 2 && 'Medium — almost there!'}
                {strengthCount === 3 && 'Strong password ✓'}
              </Text>
            </View>
          )}
        </View>

        {/* Submit */}
        <TouchableOpacity
          style={[s.btn, isAdmin ? s.btnAdmin : s.btnUser, loading && s.btnDisabled]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading
            ? <ActivityIndicator color={isAdmin ? '#0a0a0f' : '#fff'} />
            : <Text style={[s.btnText, isAdmin && s.btnTextAdmin]}>
                {mode === 'login' ? (isAdmin ? 'Sign In to Admin' : 'Sign In') : (isAdmin ? 'Create Admin Account' : 'Create Account')}
              </Text>
          }
        </TouchableOpacity>

        {/* Bottom links */}
        {mode === 'login' ? (
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Text style={s.link}>
              Don't have an account?{' '}
              <Text style={[s.linkBold, isAdmin && s.linkBoldAdmin]} onPress={() => switchMode('signup')}>Sign up</Text>
            </Text>
            {!isAdmin && (
              <Text style={s.linkSub}>
                Didn't get verification email?{' '}
                <Text style={s.linkSubBold} onPress={() => router.push({ pathname: '/(auth)/verify-email', params: { email } })}>Resend</Text>
              </Text>
            )}
          </View>
        ) : (
          <Text style={[s.link, { textAlign: 'center' }]}>
            Already have an account?{' '}
            <Text style={[s.linkBold, isAdmin && s.linkBoldAdmin]} onPress={() => switchMode('login')}>Sign in</Text>
          </Text>
        )}

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  inner: { padding: 24, gap: 16, flexGrow: 1, justifyContent: 'center' },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  logoBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#22c55e', alignItems: 'center', justifyContent: 'center' },
  logoBoxAdmin: { backgroundColor: '#eab308' },
  logoEmoji: { fontSize: 18 },
  logoText: { color: '#fff', fontWeight: '800', fontSize: 20, letterSpacing: -0.5 },
  adminBadge: { backgroundColor: 'rgba(234,179,8,0.15)', borderWidth: 1, borderColor: 'rgba(234,179,8,0.3)', borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2 },
  adminBadgeText: { color: '#eab308', fontSize: 11, fontWeight: '600' },
  tabRow: { flexDirection: 'row', backgroundColor: '#18181b', borderWidth: 1, borderColor: '#27272a', borderRadius: 16, padding: 6, gap: 6 },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12 },
  tabBtnUser: { backgroundColor: '#22c55e' },
  tabBtnAdmin: { backgroundColor: '#eab308' },
  tabText: { color: '#71717a', fontSize: 14, fontWeight: '600' },
  tabTextUser: { color: '#fff' },
  tabTextAdmin: { color: '#0a0a0f' },
  title: { color: '#fff', fontSize: 22, fontWeight: '800' },
  subtitle: { color: '#71717a', fontSize: 13 },
  modeRow: { flexDirection: 'row', backgroundColor: '#18181b', borderWidth: 1, borderColor: '#27272a', borderRadius: 12, padding: 4, gap: 4 },
  modeBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  modeBtnUser: { backgroundColor: '#22c55e' },
  modeBtnAdmin: { backgroundColor: '#eab308' },
  modeBtnText: { color: '#71717a', fontSize: 13, fontWeight: '600' },
  modeBtnTextUser: { color: '#fff' },
  modeBtnTextAdmin: { color: '#0a0a0f' },
  adminWarn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(234,179,8,0.08)', borderWidth: 1, borderColor: 'rgba(234,179,8,0.2)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  adminWarnText: { color: 'rgba(234,179,8,0.9)', fontSize: 12 },
  alertError: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  alertErrorText: { color: '#f87171', fontSize: 13, flex: 1 },
  alertInfo: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: 'rgba(34,197,94,0.1)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.2)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  alertInfoText: { color: '#4ade80', fontSize: 13, flex: 1 },
  inputWrap: { gap: 6 },
  label: { color: '#a1a1aa', fontSize: 12, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#18181b', borderRadius: 12, borderWidth: 1, borderColor: '#27272a', paddingHorizontal: 12 },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, color: '#fff', paddingVertical: 13, fontSize: 14 },
  eyeBtn: { padding: 4 },
  strengthBar: { flex: 1, height: 3, borderRadius: 4 },
  strengthText: { fontSize: 11 },
  btn: { borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 4 },
  btnUser: { backgroundColor: '#22c55e' },
  btnAdmin: { backgroundColor: '#eab308' },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  btnTextAdmin: { color: '#0a0a0f' },
  link: { color: '#71717a', fontSize: 13 },
  linkBold: { color: '#22c55e', fontWeight: '700' },
  linkBoldAdmin: { color: '#eab308' },
  linkSub: { color: '#52525b', fontSize: 12 },
  linkSubBold: { color: '#a1a1aa' },
});
