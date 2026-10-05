import { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, StatusBar, ScrollView } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/lib/api';

type Status = 'idle' | 'verifying' | 'success' | 'error' | 'resent';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { token, email: paramEmail } = useLocalSearchParams<{ token?: string; email?: string }>();
  const [status, setStatus] = useState<Status>(token ? 'verifying' : 'idle');
  const [message, setMessage] = useState('');
  const [resendEmail, setResendEmail] = useState(paramEmail || '');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    api.get(`/api/auth/verify-email?token=${token}`)
      .then(({ data }) => { setStatus('success'); setMessage(data.message); })
      .catch((err) => { setStatus('error'); setMessage(err?.response?.data?.error || 'Verification failed'); });
  }, [token]);

  const handleResend = async () => {
    if (!resendEmail) return;
    setLoading(true);
    try {
      await api.post('/api/auth/resend-verification', { email: resendEmail });
      setStatus('resent');
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Failed to resend');
      setStatus('error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" backgroundColor="#151210" />
      <ScrollView contentContainerStyle={s.inner}>

        {/* Logo */}
        <View style={s.logoRow}>
          <View style={s.logoBox}><Text style={s.logoEmoji}>🏏</Text></View>
          <Text style={s.logoText}>Gullycast</Text>
        </View>

        <View style={s.card}>

          {status === 'verifying' && (
            <>
              <View style={[s.iconWrap, { borderColor: 'rgba(34,197,94,0.2)', backgroundColor: 'rgba(34,197,94,0.1)' }]}>
                <ActivityIndicator color="#4f8a5b" size="large" />
              </View>
              <Text style={s.cardTitle}>Verifying your email</Text>
              <Text style={s.cardSub}>Please wait a moment...</Text>
            </>
          )}

          {status === 'success' && (
            <>
              <View style={[s.iconWrap, { borderColor: 'rgba(34,197,94,0.3)', backgroundColor: 'rgba(34,197,94,0.15)' }]}>
                <Ionicons name="checkmark" size={32} color="#4f8a5b" />
              </View>
              <Text style={s.cardTitle}>Email verified</Text>
              <Text style={s.cardSub}>{message}</Text>
              <TouchableOpacity style={s.btn} onPress={() => router.replace('/(auth)/login')}>
                <Text style={s.btnText}>Go to Sign In</Text>
              </TouchableOpacity>
            </>
          )}

          {status === 'error' && (
            <>
              <View style={[s.iconWrap, { borderColor: 'rgba(239,68,68,0.2)', backgroundColor: 'rgba(239,68,68,0.1)' }]}>
                <Ionicons name="close" size={32} color="#e07575" />
              </View>
              <Text style={s.cardTitle}>Verification Failed</Text>
              <Text style={[s.cardSub, { color: '#e07575' }]}>{message}</Text>
              <TouchableOpacity style={[s.btn, s.btnOutline]} onPress={() => setStatus('idle')}>
                <Text style={s.btnOutlineText}>Resend Verification Email</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
                <Text style={s.linkSub}>Back to Sign In</Text>
              </TouchableOpacity>
            </>
          )}

          {status === 'resent' && (
            <>
              <View style={[s.iconWrap, { borderColor: 'rgba(34,197,94,0.2)', backgroundColor: 'rgba(34,197,94,0.1)' }]}>
                <Text style={{ fontSize: 32 }}>MAIL</Text>
              </View>
              <Text style={s.cardTitle}>Check your inbox</Text>
              <Text style={s.cardSub}>If that email is registered and unverified, a new verification link has been sent.</Text>
              <TouchableOpacity style={s.btn} onPress={() => router.replace('/(auth)/login')}>
                <Text style={s.btnText}>Back to Sign In</Text>
              </TouchableOpacity>
            </>
          )}

          {status === 'idle' && (
            <>
              <View style={[s.iconWrap, { borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' }]}>
                <Text style={{ fontSize: 32 }}>SENT</Text>
              </View>
              <Text style={s.cardTitle}>Verify your email</Text>
              <Text style={s.cardSub}>Enter your email and we'll send you a new verification link.</Text>

              <View style={s.inputRow}>
                <Ionicons name="mail-outline" size={16} color="#6e6354" style={{ marginRight: 8 }} />
                <TextInput
                  style={s.input}
                  placeholder="you@example.com"
                  placeholderTextColor="#6e6354"
                  value={resendEmail}
                  onChangeText={setResendEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              <TouchableOpacity style={[s.btn, loading && { opacity: 0.5 }]} onPress={handleResend} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Send Verification Email</Text>}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
                <Text style={s.linkSub}>Back to Sign In</Text>
              </TouchableOpacity>
            </>
          )}

        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#151210' },
  inner: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 20 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'center' },
  logoBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#4f8a5b', alignItems: 'center', justifyContent: 'center' },
  logoEmoji: { fontSize: 18 },
  logoText: { color: '#fff', fontWeight: '700', fontSize: 18 },
  card: { backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', borderRadius: 20, padding: 28, alignItems: 'center', gap: 14 },
  iconWrap: { width: 72, height: 72, borderRadius: 36, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  cardSub: { color: '#b8ac9c', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12, paddingHorizontal: 12, width: '100%' },
  input: { flex: 1, color: '#fff', paddingVertical: 13, fontSize: 14 },
  btn: { width: '100%', backgroundColor: '#4f8a5b', borderRadius: 12, padding: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  btnOutline: { backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  btnOutlineText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  linkSub: { color: '#6e6354', fontSize: 12 },
});
