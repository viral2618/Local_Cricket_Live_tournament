import { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList,
  StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getSocket, connectSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';

interface ChatMsg { id: string; username: string; message: string; created_at?: string; }

const COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f97316'];
function userColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return COLORS[Math.abs(h) % COLORS.length];
}

export default function LiveChat({ matchId }: { matchId: string }) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [connected, setConnected] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const loadedCount = useRef(0);
  const user = useAuthStore((s) => s.user);
  const me = user?.email?.split('@')[0] ?? 'Guest';

  const joinAndLoad = useCallback((socket: ReturnType<typeof getSocket>) => {
    setConnected(true);
    setMessages([]);
    loadedCount.current = 0;
    setHasMore(false);
    socket.emit('join:match', matchId);
  }, [matchId]);

  useEffect(() => {
    connectSocket();
    const socket = getSocket();

    const onConnect = () => joinAndLoad(socket);
    const onDisconnect = () => setConnected(false);

    const onHistory = (payload: any) => {
      const msgs: ChatMsg[] = Array.isArray(payload) ? payload : (payload?.msgs ?? []);
      const total: number = payload?.total ?? msgs.length;
      setMessages([...msgs].reverse());
      loadedCount.current = msgs.length;
      setHasMore(total > msgs.length);
    };

    const onPage = (payload: any) => {
      const msgs: ChatMsg[] = Array.isArray(payload?.msgs) ? payload.msgs : [];
      setMessages(prev => [...prev, ...[...msgs].reverse()]);
      loadedCount.current += msgs.length;
      setHasMore(payload?.hasMore ?? false);
      setLoadingMore(false);
    };

    const onMessage = (msg: ChatMsg) => {
      setMessages(prev => {
        if (prev.some(m => m.id === msg.id)) return prev;
        return [msg, ...prev];
      });
      loadedCount.current += 1;
    };

    // Register listeners FIRST before joining
    // so chat:history event is never missed on 2nd visit
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('chat:history', onHistory);
    socket.on('chat:page', onPage);
    socket.on('chat:message', onMessage);

    setConnected(socket.connected);

    // Always call joinAndLoad if already connected
    // onConnect handles the case when not yet connected
    if (socket.connected) {
      joinAndLoad(socket);
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('chat:history', onHistory);
      socket.off('chat:page', onPage);
      socket.off('chat:message', onMessage);
    };
  }, [matchId, joinAndLoad]);

  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    getSocket().emit('chat:page', { matchId, before: loadedCount.current });
  }, [loadingMore, hasMore, matchId]);

  const send = () => {
    const msg = text.trim();
    if (!msg) return;
    getSocket().emit('chat:send', { matchId, message: msg, username: me });
    setText('');
  };

  const renderItem = ({ item, index }: { item: ChatMsg; index: number }) => {
    const isMe = item.username === me;
    const color = userColor(item.username);
    const nextMsg = messages[index + 1];
    const showAvatar = !nextMsg || nextMsg.username !== item.username;

    return (
      <View style={[s.row, isMe && s.rowMe]}>
        {/* Avatar slot */}
        {showAvatar ? (
          <View style={[s.avatar, { backgroundColor: color + '22' }]}>
            <Text style={[s.avatarText, { color }]}>{item.username[0].toUpperCase()}</Text>
          </View>
        ) : (
          <View style={s.avatarGap} />
        )}

        {/* Bubble group */}
        <View style={[s.bubbleGroup, isMe && s.bubbleGroupMe]}>
          {showAvatar && (
            <Text style={[s.username, { color }, isMe && s.usernameMe]}>
              {isMe ? 'You' : item.username}
            </Text>
          )}
          <View style={[
            s.bubble,
            isMe ? s.bubbleMe : s.bubbleThem,
            showAvatar && (isMe ? s.bubbleMeTop : s.bubbleThemTop),
          ]}>
            <Text style={[s.msgText, isMe && s.msgTextMe]}>{item.message}</Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={s.container}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {/* Header */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          <Ionicons name="chatbubble" size={14} color="#22c55e" />
          <Text style={s.headerTitle}>Live Chat</Text>
        </View>
        <View style={s.statusRow}>
          <View style={[s.statusDot, { backgroundColor: connected ? '#22c55e' : '#52525b' }]} />
          <Text style={s.statusText}>{connected ? 'Connected' : 'Connecting...'}</Text>
        </View>
      </View>

      {/* Messages — inverted */}
      <FlatList
        data={messages}
        keyExtractor={m => m.id}
        renderItem={renderItem}
        inverted
        onEndReached={loadMore}
        onEndReachedThreshold={0.3}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={messages.length === 0 ? s.emptyContainer : s.listContent}
        ListFooterComponent={
          loadingMore ? (
            <View style={s.loadingRow}>
              <ActivityIndicator size="small" color="#52525b" />
            </View>
          ) : hasMore ? (
            <TouchableOpacity style={s.loadMoreBtn} onPress={loadMore}>
              <Text style={s.loadMoreText}>↑ Purane messages</Text>
            </TouchableOpacity>
          ) : messages.length > 0 ? (
            <Text style={s.startText}>— Shuruaat —</Text>
          ) : null
        }
        ListEmptyComponent={
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Ionicons name="chatbubble-outline" size={22} color="#3f3f46" />
            </View>
            <Text style={s.emptyTitle}>Koi message nahi abhi</Text>
            <Text style={s.emptySub}>Pehle message karo! 🏏</Text>
          </View>
        }
        style={s.list}
      />

      {/* Input */}
      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={text}
          onChangeText={setText}
          placeholder="Message likhoo..."
          placeholderTextColor="#52525b"
          onSubmitEditing={send}
          returnKeyType="send"
          maxLength={200}
        />
        <TouchableOpacity
          style={[s.sendBtn, !text.trim() && s.sendBtnOff]}
          onPress={send}
          disabled={!text.trim()}
        >
          <Ionicons name="send" size={15} color={text.trim() ? '#0f172a' : '#52525b'} />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container:      { flex: 1, backgroundColor: '#111118' },

  // Header
  header:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(255,255,255,0.03)' },
  headerLeft:     { flexDirection: 'row', alignItems: 'center', gap: 7 },
  headerTitle:    { color: '#fff', fontSize: 13, fontWeight: '600' },
  statusRow:      { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusDot:      { width: 6, height: 6, borderRadius: 3 },
  statusText:     { color: '#71717a', fontSize: 11 },

  // List
  list:           { flex: 1 },
  listContent:    { paddingHorizontal: 12, paddingVertical: 10, gap: 1 },
  emptyContainer: { flex: 1 },

  // Empty
  empty:          { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 10 },
  emptyIcon:      { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  emptyTitle:     { color: '#52525b', fontSize: 13, fontWeight: '600' },
  emptySub:       { color: '#3f3f46', fontSize: 12 },

  // Load more
  loadingRow:     { alignItems: 'center', paddingVertical: 12 },
  loadMoreBtn:    { alignItems: 'center', paddingVertical: 10 },
  loadMoreText:   { color: '#52525b', fontSize: 11 },
  startText:      { color: '#3f3f46', fontSize: 11, textAlign: 'center', paddingVertical: 10 },

  // Message row
  row:            { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginVertical: 1 },
  rowMe:          { flexDirection: 'row-reverse' },

  // Avatar
  avatar:         { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginBottom: 2 },
  avatarText:     { fontSize: 11, fontWeight: '700' },
  avatarGap:      { width: 28, flexShrink: 0 },

  // Bubble
  bubbleGroup:    { maxWidth: '75%', gap: 2, alignItems: 'flex-start' },
  bubbleGroupMe:  { alignItems: 'flex-end' },
  username:       { fontSize: 11, fontWeight: '600', paddingHorizontal: 4, color: '#71717a' },
  usernameMe:     { textAlign: 'right' },
  bubble:         { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18 },
  bubbleMe:       { backgroundColor: '#22c55e', borderBottomRightRadius: 4 },
  bubbleThem:     { backgroundColor: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 4 },
  bubbleMeTop:    { borderTopRightRadius: 18 },
  bubbleThemTop:  { borderTopLeftRadius: 18 },
  msgText:        { color: '#e4e4e7', fontSize: 13, lineHeight: 19 },
  msgTextMe:      { color: '#fff' },

  // Input
  inputRow:       { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(255,255,255,0.02)', alignItems: 'center' },
  input:          { flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', color: '#fff', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 13, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  sendBtn:        { width: 40, height: 40, borderRadius: 12, backgroundColor: '#22c55e', alignItems: 'center', justifyContent: 'center' },
  sendBtnOff:     { backgroundColor: 'rgba(255,255,255,0.06)' },
});
