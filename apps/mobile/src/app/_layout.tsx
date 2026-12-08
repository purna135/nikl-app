import { useEffect, useState } from 'react';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { palette } from '@nikl/tokens';
import { DialogHost } from '@/components/dialog';
import { FlashBanner } from '@/components/flash';
import { ShareHost } from '@/components/share-sheet';
import { Button } from '@/components/ui';
import { trackAppOpened } from '@/lib/analytics';
import { AuthProvider, useAuth } from '@/lib/auth';
import { usePushNotifications } from '@/lib/push';

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const p = dark ? palette.dark : palette.light;
  const base = dark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: p.accent, background: p.app, card: p.app, text: p.ink, border: p.hair },
  };

  useEffect(() => {
    trackAppOpened();
  }, []);

  return (
    <AuthProvider>
      <ThemeProvider value={theme}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <View style={styles.root}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="login" options={{ presentation: 'modal' }} />
            <Stack.Screen name="profile-setup" options={{ gestureEnabled: false }} />
            <Stack.Screen name="event/[slug]" />
            <Stack.Screen name="book/[slug]" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="club/[handle]/index" />
            <Stack.Screen name="club/[handle]/followers" />
            <Stack.Screen name="u/[username]/index" />
            <Stack.Screen name="u/[username]/followers" />
            <Stack.Screen name="u/[username]/following" />
            <Stack.Screen name="post/[id]" />
            <Stack.Screen name="checkin/index" />
            <Stack.Screen name="checkin/[occurrenceId]" />
            <Stack.Screen name="activity" />
            <Stack.Screen name="settings/index" />
            <Stack.Screen name="settings/privacy" />
            <Stack.Screen name="settings/notifications" />
            <Stack.Screen name="settings/delete-account" />
            {/* No swipe-back: it would lose unsaved changes (✕ and Android back ask first). */}
            <Stack.Screen name="settings/profile" options={{ gestureEnabled: false }} />
            <Stack.Screen
              name="stories"
              options={{ presentation: 'fullScreenModal', animation: 'fade', contentStyle: { backgroundColor: '#000000' }, gestureEnabled: false }}
            />
            {/* Composers slide up but are ordinary screens, so a closing sheet never clashes with them. No swipe-back: it would lose the draft. */}
            <Stack.Screen name="create/post" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="create/plan" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="create/moment" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            {/* Running a club in the app (DECISIONS.md P47). Forms slide up with no swipe-back, like the composers. */}
            <Stack.Screen name="organize/new-club" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="organize/[clubId]/organizers" />
            <Stack.Screen name="organize/[clubId]/money" />
            <Stack.Screen name="organize/[clubId]/content" />
            <Stack.Screen name="organize/[clubId]/insights" />
            <Stack.Screen name="organize/[clubId]/edit" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="organize/event/new" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="organize/event/[eventId]" />
            <Stack.Screen name="organize/event/[eventId]/edit" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="organize/event/[eventId]/add-date" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="organize/date/[occurrenceId]" />
            <Stack.Screen name="organize/date/[occurrenceId]/edit" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
          </Stack>
          <FlashBanner />
          <ShareHost />
          <DialogHost />
          <PushNotifications />
        </View>
      </ThemeProvider>
    </AuthProvider>
  );
}

/** Notification banners, taps and the push token (does nothing in Expo Go). */
function PushNotifications() {
  const { session } = useAuth();
  usePushNotifications(session?.user.id ?? null);
  return null;
}

/**
 * Shown instead of the app when a screen crashes. Calm words and a way back; the error itself is
 * only logged (it means nothing to people and could show private details).
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const dark = useColorScheme() === 'dark';
  const p = dark ? palette.dark : palette.light;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    console.error('Nikl crashed:', error);
  }, [error]);

  const tryAgain = async () => {
    setBusy(true);
    try {
      await retry();
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.crash, { backgroundColor: p.app }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Text style={styles.crashEmoji} accessibilityElementsHidden importantForAccessibility="no">
        😕
      </Text>
      <Text style={[styles.crashTitle, { color: p.ink }]} accessibilityRole="header">
        Something went wrong
      </Text>
      <Text style={[styles.crashBody, { color: p.muted }]}>Sorry about that. Try again, and if it keeps happening, close Nikl and open it again.</Text>
      <View style={styles.crashButton}>
        <Button label="Try again" onPress={tryAgain} busy={busy} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  crash: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  crashEmoji: { fontSize: 40 },
  crashTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  crashBody: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 320 },
  crashButton: { alignSelf: 'stretch', marginTop: 8 },
});
