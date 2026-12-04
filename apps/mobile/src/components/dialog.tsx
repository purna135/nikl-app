import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chooseDialog, useDialogFor, type Dialog, type DialogButton } from '@/lib/dialog';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/**
 * Draws Nikl's dialogs (lib/dialog.ts) over whatever it's placed in: the root layout, and inside
 * every pop-up window. One or two buttons: a card in the middle, the main button on the right
 * (red when it deletes or removes). Three or more: a sheet from the bottom with Cancel at the end.
 * Tapping outside or the back button counts as Cancel.
 */
export function DialogHost() {
  const dialog = useDialogFor();
  if (!dialog) return null;
  return <DialogView key={dialog.id} dialog={dialog} />;
}

function DialogView({ dialog }: { dialog: Dialog }) {
  const t = useNiklTheme();
  const insets = useSafeAreaInsets();
  const [shown] = useState(() => new Animated.Value(0));
  const sheet = dialog.buttons.length > 2;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (reduce) => {
        if (!active) return;
        if (reduce) shown.setValue(1);
        else Animated.timing(shown, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      },
      () => shown.setValue(1),
    );
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      chooseDialog(null);
      return true;
    });
    return () => {
      active = false;
      back.remove();
    };
  }, [shown]);

  const cancel = dialog.buttons.find((b) => b.style === 'cancel');
  const others = dialog.buttons.filter((b) => b !== cancel);
  const colorOf = (b: DialogButton) => (b.style === 'destructive' ? t.like : t.ink);

  const panel = sheet ? (
    <Animated.View
      style={[
        styles.sheet,
        { backgroundColor: t.surface, paddingBottom: Math.max(insets.bottom, space.md), opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] },
      ]}>
      <View style={[styles.grab, { backgroundColor: t.line }]} />
      <Text style={[styles.sheetTitle, { color: t.ink }]} accessibilityRole="header">
        {dialog.title}
      </Text>
      {dialog.message ? <Text style={[styles.message, styles.sheetMessage, { color: t.muted }]}>{dialog.message}</Text> : null}
      <View style={[styles.sheetList, { borderTopColor: t.hair }]}>
        {others.map((b) => (
          <Pressable
            key={b.text}
            onPress={() => chooseDialog(b)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.sheetRow, { borderBottomColor: t.hair, backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
            <Text style={[styles.sheetRowText, { color: colorOf(b) }]}>{b.text}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={() => chooseDialog(cancel ?? null)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.sheetCancel, { backgroundColor: pressed ? t.line : t.surface2 }]}>
        <Text style={[styles.sheetRowText, { color: t.ink, fontWeight: '700' }]}>{cancel?.text ?? 'Cancel'}</Text>
      </Pressable>
    </Animated.View>
  ) : (
    <Animated.View
      style={[styles.card, { backgroundColor: t.surface, opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}
      accessibilityViewIsModal>
      <Text style={[styles.title, { color: t.ink }]} accessibilityRole="header">
        {dialog.title}
      </Text>
      {dialog.message ? <Text style={[styles.message, { color: t.muted }]}>{dialog.message}</Text> : null}
      <View style={styles.buttons}>
        {[...(cancel ? [cancel] : []), ...others].map((b, i, all) => {
          const main = i === all.length - 1 && b !== cancel;
          const danger = b.style === 'destructive';
          return (
            <Pressable
              key={b.text}
              onPress={() => chooseDialog(b)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: main ? (danger ? t.like : t.ink) : t.surface2, opacity: pressed ? 0.8 : 1 },
              ]}>
              <Text style={[styles.buttonText, { color: main ? t.app : danger ? t.like : t.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                {b.text}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );

  return (
    <View style={[StyleSheet.absoluteFill, sheet ? styles.atBottom : styles.inMiddle]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { opacity: shown }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => chooseDialog(null)} accessibilityRole="button" accessibilityLabel="Close" />
      </Animated.View>
      {panel}
    </View>
  );
}

const styles = StyleSheet.create({
  inMiddle: { alignItems: 'center', justifyContent: 'center', padding: space.xl, zIndex: 1000, elevation: 1000 },
  atBottom: { justifyContent: 'flex-end', zIndex: 1000, elevation: 1000 },
  dim: { backgroundColor: 'rgba(0,0,0,0.5)' },
  card: { width: '100%', maxWidth: 360, borderRadius: radius.xl, padding: space.lg, gap: space.sm },
  title: { fontSize: fontSize.lg + 1, fontWeight: '800', letterSpacing: -0.2 },
  message: { fontSize: fontSize.md, lineHeight: 20 },
  buttons: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  button: { flex: 1, minHeight: touchTarget, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md },
  buttonText: { fontSize: fontSize.md, fontWeight: '700' },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xs },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: space.sm },
  sheetTitle: { fontSize: fontSize.lg, fontWeight: '800', textAlign: 'center' },
  sheetMessage: { textAlign: 'center' },
  sheetList: { marginTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  sheetRow: { minHeight: touchTarget + 8, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  sheetRowText: { fontSize: fontSize.md + 1, fontWeight: '600' },
  sheetCancel: { minHeight: touchTarget + 4, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginTop: space.md },
});
