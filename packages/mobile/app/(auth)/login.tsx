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
  const strengthColor = ['#d2432e', '#c9992f', '#4f8a5b'][Math.min(strengthCount - 1, 2)] || '#4c4239';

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
      <StatusBar barStyle="light-content" backgroundColor="#151210" />
      <ScrollView contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled">

        {/* Logo */}
        <View style={s.logoRow}>
          <View style={[s.logoBox, isAdmin && s.logoBoxAdmin]}>
            <Text style={s.logoEmoji}>{isAdmin ? 'ADMIN' : 'GC'}</Text>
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
                color={tab === t ? (t === 'admin' ? '#151210' : '#fff') : '#8b8073'}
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
            {isAdmin ? (mode === 'login' ? 'Organiser sign in' : 'Create organiser account') : (mode === 'login' ? 'Welcome back' : 'Create account 🚀')}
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
            <Ionicons name="shield-outline" size={14} color="#c9992f" />
            <Text style={s.adminWarnText}>Restricted area — admin credentials only</Text>
          </View>
        )}

        {/* Error / Info */}
        {!!error && (
          <View style={s.alertError}>
            <Ionicons name="alert-circle-outline" size={16} color="#e07575" />
            <Text style={s.alertErrorText}>{error}</Text>
          </View>
        )}
        {!!info && (
          <View style={s.alertInfo}>
            <Ionicons name="checkmark-circle-outline" size={16} color="#7fbe8c" />
            <Text style={s.alertInfoText}>{info}</Text>
          </View>
        )}

        {/* Email */}
        <View style={s.inputWrap}>
          <Text style={s.label}>Email address</Text>
          <View style={s.inputRow}>
            <Ionicons name="mail-outline" size={16} color="#6e6354" style={s.inputIcon} />
            <TextInput
              style={s.input}
              placeholder="you@example.com"
              placeholderTextColor="#6e6354"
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
            <Ionicons name="lock-closed-outline" size={16} color="#6e6354" style={s.inputIcon} />
            <TextInput
              style={s.input}
              placeholder={mode === 'signup' ? 'Min 8 chars, 1 uppercase, 1 number' : '••••••••'}
              placeholderTextColor="#6e6354"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPass}
            />
            <TouchableOpacity onPress={() => setShowPass(!showPass)} style={s.eyeBtn}>
              <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={18} color="#6e6354" />
            </TouchableOpacity>
          </View>

          {/* Password strength */}
          {mode === 'signup' && password.length > 0 && (
            <View style={{ gap: 6, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {passwordChecks.map((ok, i) => (
                  <View key={i} style={[s.strengthBar, { backgroundColor: ok ? strengthColor : '#3a332d' }]} />
                ))}
              </View>
              <Text style={[s.strengthText, { color: strengthColor }]}>
                {strengthCount === 0 && 'Too weak'}
                {strengthCount === 1 && 'Weak — add uppercase & number'}
                {strengthCount === 2 && 'Medium — almost there!'}
                {strengthCount === 3 && 'Strong password'}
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
            ? <ActivityIndicator color={isAdmin ? '#151210' : '#fff'} />
            : <Text style={[s.btnText, isAdmin && s.btnTextAdmin]}>
                {mode === 'login' ? (isAdmin ? 'Sign In to Admin' : 'Sign In') : (isAdmin ? 'Create organiser account' : 'Create Account')}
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
  container: { flex: 1, backgroundColor: '#151210' },
  inner: { padding: 24, gap: 16, flexGrow: 1, justifyContent: 'center' },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  logoBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#4f8a5b', alignItems: 'center', justifyContent: 'center' },
  logoBoxAdmin: { backgroundColor: '#c9992f' },
  logoEmoji: { fontSize: 18 },
  logoText: { color: '#fff', fontWeight: '800', fontSize: 20, letterSpacing: -0.5 },
  adminBadge: { backgroundColor: 'rgba(234,179,8,0.15)', borderWidth: 1, borderColor: 'rgba(234,179,8,0.3)', borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2 },
  adminBadgeText: { color: '#c9992f', fontSize: 11, fontWeight: '600' },
  tabRow: { flexDirection: 'row', backgroundColor: '#28231f', borderWidth: 1, borderColor: '#3a332d', borderRadius: 16, padding: 6, gap: 6 },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12 },
  tabBtnUser: { backgroundColor: '#4f8a5b' },
  tabBtnAdmin: { backgroundColor: '#c9992f' },
  tabText: { color: '#8b8073', fontSize: 14, fontWeight: '600' },
  tabTextUser: { color: '#fff' },
  tabTextAdmin: { color: '#151210' },
  title: { color: '#fff', fontSize: 22, fontWeight: '800' },
  subtitle: { color: '#8b8073', fontSize: 13 },
  modeRow: { flexDirection: 'row', backgroundColor: '#28231f', borderWidth: 1, borderColor: '#3a332d', borderRadius: 12, padding: 4, gap: 4 },
  modeBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  modeBtnUser: { backgroundColor: '#4f8a5b' },
  modeBtnAdmin: { backgroundColor: '#c9992f' },
  modeBtnText: { color: '#8b8073', fontSize: 13, fontWeight: '600' },
  modeBtnTextUser: { color: '#fff' },
  modeBtnTextAdmin: { color: '#151210' },
  adminWarn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(234,179,8,0.08)', borderWidth: 1, borderColor: 'rgba(234,179,8,0.2)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  adminWarnText: { color: 'rgba(234,179,8,0.9)', fontSize: 12 },
  alertError: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  alertErrorText: { color: '#e07575', fontSize: 13, flex: 1 },
  alertInfo: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: 'rgba(34,197,94,0.1)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.2)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  alertInfoText: { color: '#7fbe8c', fontSize: 13, flex: 1 },
  inputWrap: { gap: 6 },
  label: { color: '#b8ac9c', fontSize: 12, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#28231f', borderRadius: 12, borderWidth: 1, borderColor: '#3a332d', paddingHorizontal: 12 },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, color: '#fff', paddingVertical: 13, fontSize: 14 },
  eyeBtn: { padding: 4 },
  strengthBar: { flex: 1, height: 3, borderRadius: 4 },
  strengthText: { fontSize: 11 },
  btn: { borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 4 },
  btnUser: { backgroundColor: '#4f8a5b' },
  btnAdmin: { backgroundColor: '#c9992f' },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  btnTextAdmin: { color: '#151210' },
  link: { color: '#8b8073', fontSize: 13 },
  linkBold: { color: '#4f8a5b', fontWeight: '700' },
  linkBoldAdmin: { color: '#c9992f' },
  linkSub: { color: '#6e6354', fontSize: 12 },
  linkSubBold: { color: '#b8ac9c' },
});
