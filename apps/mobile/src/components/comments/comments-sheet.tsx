import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReportBody } from '@/components/comments/report';
import { openPerson } from '@/components/feed';
import { Icon, ICONS } from '@/components/icon';
import { PersonAvatar } from '@/components/social';
import { Button, IconAction } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { addComment, COMMENT_MAX, deleteComment, fetchComments, shortAgo, threaded, type Comment, type CommentTarget } from '@/lib/comments';
import { useHidden } from '@/lib/safety';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
import { closeOpenDialog, showDialog } from '@/lib/dialog';
import { DialogHost } from '@/components/dialog';

/**
 * The comments on a post, Moment or event, in a sheet (replies under the comment they answer): the list (oldest first) with the box to write one
 * at the bottom, above the keyboard. Delete your own (or any, on your own post or club's), report
 * other people's. `onCount` hears the new number of comments after each load.
 */
export function CommentsSheet({
  target,
  onClose,
  onCount,
}: {
  target: CommentTarget | null;
  onClose: () => void;
  onCount?: (target: CommentTarget, count: number) => void;
}) {
  // Keep showing the last comments while the sheet slides away.
  const [last, setLast] = useState<CommentTarget | null>(target);
  if (target !== null && target !== last) setLast(target);
  const shown = target ?? last;
  return (
    <Modal visible={target !== null} transparent animationType="slide" onRequestClose={() => {
        if (!closeOpenDialog()) onClose();
      }} statusBarTranslucent navigationBarTranslucent>
      {shown && <CommentsBody key={`${shown.kind}:${shown.id}`} target={shown} onClose={onClose} onCount={onCount} />}
      {/* The ⋯ menu and confirmations show above the comments. */}
      {target !== null && <DialogHost />}
    </Modal>
  );
}

function CommentsBody({ target, onClose, onCount }: { target: CommentTarget; onClose: () => void; onCount?: (target: CommentTarget, count: number) => void }) {
  const t = useNiklTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { session, loading: authLoading } = useAuth();
  const hidden = useHidden();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [reporting, setReporting] = useState<Comment | null>(null);
  // Replying (P52): the comment you're answering, shown above the box.
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const input = useRef<TextInputInstance>(null);
  const list = useRef<FlatList<{ comment: Comment; reply: boolean }>>(null);
  const reportCount = useRef(onCount);
  useEffect(() => {
    reportCount.current = onCount;
  }, [onCount]);

  async function load(scrollToEnd = false) {
    try {
      const rows = await fetchComments(target);
      setComments(rows);
      setLoadedAt(Date.now());
      setFailed(false);
      reportCount.current?.(target, rows.filter((c) => !c.hidden).length);
      if (scrollToEnd) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 120);
    } catch {
      setFailed(true);
    }
  }

  // The body is keyed by what the comments are on, so this loads once per opening.
  const { kind, id } = target;
  useEffect(() => {
    let active = true;
    const on: CommentTarget = { kind, id };
    fetchComments(on).then(
      (rows) => {
        if (!active) return;
        setComments(rows);
        setLoadedAt(Date.now());
        reportCount.current?.(on, rows.filter((c) => !c.hidden).length);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [kind, id]);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setProblem(null);
    const failure = await addComment(target, body, replyTo?.comment_id ?? null);
    setSending(false);
    if (failure) return setProblem(failure);
    setDraft('');
    const wasReply = replyTo !== null;
    setReplyTo(null);
    await load(!wasReply);
  }

  function confirmDelete(c: Comment) {
    showDialog('Delete this comment?', 'It’s removed for everyone. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const failure = await deleteComment(c.comment_id);
          if (failure) showDialog('Couldn’t delete the comment', failure);
          else await load();
        },
      },
    ]);
  }

  function openActions(c: Comment) {
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (c.can_delete) buttons.push({ text: 'Delete', style: 'destructive', onPress: () => confirmDelete(c) });
    if (!c.mine) buttons.push({ text: 'Report', onPress: () => setReporting(c) });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    showDialog(c.mine ? 'Your comment' : `Comment by @${c.username ?? 'someone'}`, undefined, buttons);
  }

  const visible = threaded((comments ?? []).filter((c) => !hidden.users.has(c.user_id)));
  const startReply = (c: Comment) => {
    setReplyTo(c);
    // Like Instagram: the reply starts with their @name.
    if (c.username && !draft.startsWith(`@${c.username}`)) setDraft(`@${c.username} ${draft}`);
    setTimeout(() => input.current?.focus(), 50);
  };
  const stopReply = () => {
    if (replyTo?.username && draft.startsWith(`@${replyTo.username} `)) setDraft(draft.slice(replyTo.username.length + 2));
    setReplyTo(null);
  };
  const goToPerson = (username: string | null) => {
    if (!username) return;
    onClose();
    openPerson(username);
  };

  let content;
  if (reporting) {
    content = (
      <ScrollView contentContainerStyle={styles.report} keyboardShouldPersistTaps="handled">
        <ReportBody type="comment" id={reporting.comment_id} onClose={() => setReporting(null)} />
      </ScrollView>
    );
  } else {
    content = (
      <FlatList
        ref={list}
        data={visible}
        keyExtractor={(row) => row.comment.comment_id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <CommentRow
            comment={item.comment}
            reply={item.reply}
            now={loadedAt}
            signedIn={Boolean(session)}
            onPerson={goToPerson}
            onMore={openActions}
            onReply={startReply}
          />
        )}
        ListEmptyComponent={
          comments === null && !failed ? (
            <ActivityIndicator color={t.muted} style={styles.spinner} accessibilityLabel="Loading comments" />
          ) : failed && comments === null ? (
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: t.ink }]}>Couldn’t load comments</Text>
              <Text style={[styles.emptyBody, { color: t.muted }]}>Check your internet connection and try again.</Text>
              <Button label="Try again" kind="secondary" onPress={() => void load()} />
            </View>
          ) : (
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: t.ink }]}>No comments yet</Text>
              <Text style={[styles.emptyBody, { color: t.muted }]}>Start the conversation.</Text>
            </View>
          )
        }
      />
    );
  }

  const canSend = draft.trim().length > 0 && !sending;
  let footer = null;
  if (!reporting) {
    footer = session ? (
      <View style={[styles.footer, { borderTopColor: t.hair, paddingBottom: Math.max(insets.bottom, space.sm) }]}>
        {problem && (
          <Text style={[styles.problem, { color: t.like }]} accessibilityLiveRegion="polite">
            {problem}
          </Text>
        )}
        {replyTo && (
          <View style={styles.replying}>
            <Text style={[styles.meta, styles.shrink, { color: t.muted }]} numberOfLines={1}>
              Replying to <Text style={{ color: t.ink, fontWeight: '700' }}>@{replyTo.username ?? 'someone'}</Text>
            </Text>
            <Pressable onPress={stopReply} hitSlop={10} accessibilityRole="button" accessibilityLabel="Stop replying">
              <Icon name={ICONS.close} size={18} color={t.muted} />
            </Pressable>
          </View>
        )}
        <View style={styles.inputRow}>
          <TextInput
            ref={input}
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              if (problem) setProblem(null);
            }}
            placeholder={replyTo ? `Reply to @${replyTo.username ?? 'someone'}…` : 'Add a comment…'}
            placeholderTextColor={t.muted}
            multiline
            maxLength={COMMENT_MAX}
            editable={!sending}
            accessibilityLabel={replyTo ? 'Write a reply' : 'Add a comment'}
            style={[styles.input, { color: t.ink, backgroundColor: t.surface2 }]}
          />
          <Pressable
            onPress={send}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={replyTo ? 'Post reply' : 'Post comment'}
            accessibilityState={{ disabled: !canSend, busy: sending }}
            style={({ pressed }) => [styles.send, { opacity: !canSend ? 0.4 : pressed ? 0.7 : 1 }]}>
            {sending ? <ActivityIndicator color={t.accent} /> : <Icon name={ICONS.send} size={34} color={t.accent} />}
          </Pressable>
        </View>
      </View>
    ) : (
      <View style={[styles.footer, { borderTopColor: t.hair, paddingBottom: Math.max(insets.bottom, space.sm) }]}>
        <Button
          label="Log in to comment"
          onPress={() => {
            if (authLoading) return;
            onClose();
            router.push('/login');
          }}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.wrap}>
      <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close comments" />
      <View accessibilityViewIsModal style={[styles.panel, { backgroundColor: t.surface, height: Math.round(height * 0.72) }]}>
        <View style={[styles.header, { borderBottomColor: t.hair }]}>
          <View style={[styles.grab, { backgroundColor: t.line }]} />
          <Text style={[styles.title, { color: t.ink }]} accessibilityRole="header">
            {reporting ? 'Report' : 'Comments'}
          </Text>
          <View style={styles.close}>
            <IconAction icon={ICONS.close} size={22} label={reporting ? 'Back to comments' : 'Close comments'} onPress={reporting ? () => setReporting(null) : onClose} />
          </View>
        </View>
        {content}
        {footer}
      </View>
    </KeyboardAvoidingView>
  );
}

/** A comment, or a reply (indented, with a smaller photo). Signed-in people get "Reply" under it. */
function CommentRow({
  comment: c,
  reply,
  now,
  signedIn,
  onPerson,
  onMore,
  onReply,
}: {
  comment: Comment;
  reply: boolean;
  now: number;
  signedIn: boolean;
  onPerson: (username: string | null) => void;
  onMore: (c: Comment) => void;
  onReply: (c: Comment) => void;
}) {
  const t = useNiklTheme();
  const name = c.username ?? c.name ?? 'someone';
  const when = shortAgo(c.created_at, now);
  return (
    <View style={[styles.row, reply && styles.replyRow]}>
      <Pressable onPress={() => onPerson(c.username)} accessibilityRole="button" accessibilityLabel={`@${name}`} accessibilityHint="Opens their profile" style={styles.avatar}>
        <PersonAvatar name={c.name ?? name} avatarUrl={c.avatar_url} seed={c.user_id} size={reply ? 26 : 34} />
      </Pressable>
      <View style={styles.rowText} accessible accessibilityLabel={`${name}, ${when === 'now' ? 'just now' : `${when} ago`}: ${c.body}`}>
        <Text style={[styles.meta, { color: t.muted }]}>
          <Text style={[styles.name, { color: t.ink }]}>{name}</Text>
          {`  ${when}`}
        </Text>
        <Text style={[styles.body, { color: t.ink }]}>{c.body}</Text>
        {c.hidden && <Text style={[styles.hiddenNote, { color: t.warn }]}>Only you can see this for now. Nikl is taking a look after a report.</Text>}
        {signedIn && !c.hidden && (
          <Pressable onPress={() => onReply(c)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Reply to @${name}`} style={styles.replyButton}>
            <Text style={[styles.replyText, { color: t.muted }]}>Reply</Text>
          </Pressable>
        )}
      </View>
      {signedIn && (c.can_delete || !c.mine) ? (
        <IconAction icon={ICONS.more} size={18} color={t.muted} label="Comment options" hint={c.can_delete ? 'Delete or report' : 'Report this comment'} onPress={() => onMore(c)} />
      ) : (
        <View style={styles.moreSpace} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  panel: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: 'hidden' },
  header: { alignItems: 'center', paddingTop: space.sm, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: touchTarget + space.lg },
  grab: { width: 40, height: 4, borderRadius: 2, marginBottom: space.sm },
  title: { fontSize: fontSize.lg, fontWeight: '700' },
  close: { position: 'absolute', right: space.xs, top: space.sm + 2 },
  listContent: { paddingVertical: space.sm, flexGrow: 1 },
  report: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  spinner: { marginTop: space.xxl },
  empty: { alignItems: 'center', gap: space.sm, paddingHorizontal: space.xl, paddingTop: space.xxl },
  emptyTitle: { fontSize: fontSize.lg, fontWeight: '700' },
  emptyBody: { fontSize: fontSize.md, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: space.md, paddingRight: space.xs, paddingVertical: space.xs },
  avatar: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 2 },
  rowText: { flex: 1, minWidth: 0, paddingLeft: space.xs, paddingTop: space.xs, gap: 2 },
  meta: { fontSize: fontSize.sm },
  name: { fontWeight: '700', fontSize: fontSize.sm + 0.5 },
  body: { fontSize: fontSize.md, lineHeight: 20 },
  hiddenNote: { fontSize: fontSize.sm, marginTop: 2 },
  moreSpace: { width: space.sm },
  replyRow: { paddingLeft: space.md + 40 },
  replyButton: { alignSelf: 'flex-start', paddingVertical: 4 },
  replyText: { fontSize: fontSize.sm, fontWeight: '700' },
  replying: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
  shrink: { flex: 1, minWidth: 0 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.md, paddingTop: space.sm, gap: space.xs },
  problem: { fontSize: fontSize.sm },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs },
  input: {
    flex: 1,
    minHeight: touchTarget,
    maxHeight: 120,
    borderRadius: radius.xl,
    paddingHorizontal: space.md,
    paddingTop: space.sm + 3,
    paddingBottom: space.sm + 3,
    fontSize: fontSize.md + 1,
    textAlignVertical: 'center',
  },
  send: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
});
