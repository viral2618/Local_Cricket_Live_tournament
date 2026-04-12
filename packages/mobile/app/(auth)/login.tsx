import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { login } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

export default function LoginScreen() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) return Alert.alert('Error', 'Fill in all fields');
    setLoading(true);
    try {
      const { data } = await login(email.trim().toLowerCase(), password);
      setAuth(data.token, data.user);
      router.replace('/(tabs)');
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const msg = err?.response?.data?.error || 'Login failed';
      if (code === 'EMAIL_NOT_VERIFIED') {
        Alert.alert('Email Not Verified', 'Please verify your email before logging in.');
      } else {
        Alert.alert('Login Failed', msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor="#0f172a" />

      <View style={s.logoWrap}>
        <Ionicons name="trophy" size={38} color="#22c55e" />
      </View>
      <Text style={s.title}>Cricket Live</Text>
      <Text style={s.subtitle}>Sign in to your account</Text>

      <View style={s.form}>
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

        <View style={s.inputWrap}>
          <Text style={s.label}>Password</Text>
          <View style={s.inputRow}>
            <Ionicons name="lock-closed-outline" size={18} color="#475569" style={s.inputIcon} />
            <TextInput
              style={s.input}
              placeholder="Enter password"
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

        <TouchableOpacity style={[s.btn, loading && s.btnDisabled]} onPress={handleLogin} disabled={loading}>
          {loading ? <ActivityIndicator color="#0f172a" /> : <Text style={s.btnText}>Sign In</Text>}
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={() => router.push('/(auth)/register')}>
        <Text style={s.link}>Don't have an account? <Text style={s.linkBold}>Register</Text></Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  logoWrap: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#1e293b', borderWidth: 2, borderColor: '#22c55e', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#f8fafc', fontSize: 28, fontWeight: '800' },
  subtitle: { color: '#64748b', fontSize: 14, marginBottom: 8 },
  form: { width: '100%', gap: 14 },
  inputWrap: { gap: 6 },
  label: { color: '#94a3b8', fontSize: 13, fontWeight: '600', marginLeft: 2 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1e293b', borderRadius: 10, borderWidth: 1, borderColor: '#334155', paddingHorizontal: 12 },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, color: '#f8fafc', paddingVertical: 14, fontSize: 15 },
  eyeBtn: { padding: 4 },
  btn: { backgroundColor: '#22c55e', borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 4 },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#0f172a', fontWeight: '800', fontSize: 16 },
  link: { color: '#64748b', fontSize: 14 },
  linkBold: { color: '#22c55e', fontWeight: '700' },
});
