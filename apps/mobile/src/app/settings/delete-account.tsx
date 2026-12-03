import { useState } from 'react';
import { router } from 'expo-router';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, EmptyState, T } from '@/components/ui';
import { deleteMyAccount, shareMyData } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { showFlash } from '@/lib/flash';
import { logOut } from '@/lib/push';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** What the person types to unlock the button. */
const CONFIRM_WORD = 'delete';

const DELETED = [
  'Your posts, stories and photos',
  'Your likes, follows and saves',
  'Your badges and notifications',
  'Your profile: name, username, photo and bio',
];

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/settings/notifications');
}

/** Back to Home, logged out, with nothing of the old account left on the screen stack. */
function goHome() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}

/**
 * Delete my account (Settings → Your account). Says plainly what goes and what stays, asks the
 * person to type "delete", then asks once more. The server may refuse (an upcoming paid ticket, a
 * live club they're the only organizer of); its reason is shown as it is.
 */
export default function DeleteAccountScreen() {
  const t = useNiklTheme();
  const { loading, session } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  // Set once the account is gone, so the logged-out screen never flashes before we leave.
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);

  const ready = typed.trim().toLowerCase() === CONFIRM_WORD;

  const run = async () => {
    setBusy(true);
    setProblem(null);
    const result = await deleteMyAccount();
    if (!result.ok) {
      setBusy(false);
      setProblem(result.message);
      return;
    }
    setDone(true);
    // The account is gone on the server; logging out on this phone must never get stuck.
    await logOut({ accountDeleted: true }).catch(() => {});
    goHome();
    showFlash('Your account is deleted.');
  };

  const confirm = () => {
    if (!ready || busy) return;
    Alert.alert('Delete your account?', 'This can’t be undone.', [
      { text: 'Keep my account', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void run() },
    ]);
  };

  const copyFirst = async () => {
    setCopying(true);
    const trouble = await shareMyData();
    setCopying(false);
    if (trouble) Alert.alert('Couldn’t get your data', trouble);
  };

  let body;
  if (!loading && !session && !done) {
    body = (
      <EmptyState
        emoji="🔒"
        title="Log in first"
        body="Log in with the phone number of the account you want to delete."
        action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
      />
    );
  } else {
    body = (
      <>
        <View style={{ gap: space.sm }}>
          <T variant="heading" accessibilityRole="header">
            Delete your Nikl account?
          </T>
          <T variant="muted">This can’t be undone. You can sign up again with the same number later, but you’ll start fresh.</T>
        </View>

        <View style={[styles.box, { backgroundColor: t.surface2 }]}>
          <T style={styles.boxTitle} accessibilityRole="header">
            What’s deleted
          </T>
          {DELETED.map((line) => (
            <View key={line} style={styles.bulletRow}>
              <Text style={[styles.bullet, { color: t.muted }]} accessibilityElementsHidden importantForAccessibility="no">
                •
              </Text>
              <T style={styles.bulletText}>{line}</T>
            </View>
          ))}
          <T variant="small">Upcoming free RSVPs are cancelled, so your spots go to others.</T>
        </View>

        <View style={[styles.box, { backgroundColor: t.surface2 }]}>
          <T style={styles.boxTitle} accessibilityRole="header">
            What Nikl keeps
          </T>
          <T>
            Your bookings, tickets and payments stay, shown as “Deleted account”. The law asks us to keep records of money. Reports you made stay too, as safety records.
          </T>
        </View>

        <Pressable
          onPress={copyFirst}
          disabled={copying}
          accessibilityRole="button"
          accessibilityState={{ busy: copying, disabled: copying }}
          hitSlop={8}
          style={({ pressed }) => [styles.textButton, { opacity: copying ? 0.5 : pressed ? 0.6 : 1 }]}>
          <Text style={[styles.textButtonLabel, { color: t.accent }]}>{copying ? 'Getting your data…' : 'Download my data first'}</Text>
        </Pressable>

        <View style={{ gap: space.sm }}>
          <T style={{ fontWeight: '600' }}>Type “{CONFIRM_WORD}” to confirm</T>
          <TextInput
            style={[styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }]}
            value={typed}
            onChangeText={setTyped}
            placeholder={CONFIRM_WORD}
            placeholderTextColor={t.muted}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            editable={!busy}
            returnKeyType="done"
            onSubmitEditing={confirm}
            accessibilityLabel={`Type ${CONFIRM_WORD} to confirm`}
          />
        </View>

        {problem && (
          <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
            {problem}
          </Text>
        )}
        <Button label="Delete my account" kind="danger" onPress={confirm} disabled={!ready} busy={busy} />
      </>
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={goBack}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.back, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.backGlyph, { color: t.ink }]}>←</Text>
        </Pressable>
        <Text style={[styles.topTitle, { color: t.ink }]} accessibilityRole="header">
          Delete account
        </Text>
      </View>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 22, fontWeight: '600' },
  topTitle: { fontSize: fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  content: { padding: space.lg, paddingTop: space.xs, gap: space.lg, paddingBottom: space.xxl },
  box: { borderRadius: radius.lg, padding: space.md, gap: space.sm },
  boxTitle: { fontWeight: '700' },
  bulletRow: { flexDirection: 'row', gap: space.sm },
  bullet: { fontSize: fontSize.lg, lineHeight: 20 },
  bulletText: { flex: 1 },
  textButton: { alignSelf: 'flex-start', minHeight: touchTarget, justifyContent: 'center' },
  textButtonLabel: { fontSize: fontSize.md + 1, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 50, paddingHorizontal: space.md, fontSize: 16 },
  error: { fontSize: fontSize.md },
});
