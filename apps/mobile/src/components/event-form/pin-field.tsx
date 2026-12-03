import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AREA_CENTERS, type Area } from '@nikl/utils';
import { Icon } from '@/components/social';
import { Button, T } from '@/components/ui';
import { pinInIndia, type Pin } from '@/lib/event-form';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
import { FieldError, TextButton } from './form-bits';
import { PinMap } from './pin-map';

/**
 * The venue's map pin: a row that says whether there is one, and a full-screen map to drop or move
 * it (tap where it happens). Optional: events without a pin still show in lists, just not on the map.
 *
 * Expo Go has no native map, so there it explains where the pin can be added instead (`laterNote`).
 */
export function PinField({
  value,
  area,
  venueName,
  onChange,
  busy,
  laterNote,
  error,
}: {
  value: Pin | null;
  area: string | null;
  venueName: string;
  /** A new pin, or null to remove it. May be async (the manage screen saves straight away). */
  onChange: (pin: Pin | null) => void | Promise<void>;
  busy?: boolean;
  laterNote: string;
  error?: string;
}) {
  const t = useNiklTheme();
  const [open, setOpen] = useState(false);

  if (!PinMap) {
    return (
      <View style={[styles.box, { borderColor: t.line }]}>
        <Text style={[styles.status, { color: t.ink }]}>{value ? '📍 Pin added' : '📍 No map pin yet'}</Text>
        <T variant="small">{laterNote}</T>
      </View>
    );
  }

  return (
    <View style={[styles.box, { borderColor: t.line }]}>
      <Text style={[styles.status, { color: t.ink }]}>{value ? '📍 Pin added' : '📍 No map pin yet'}</Text>
      <T variant="small">
        {value ? 'It shows on the Explore map.' : 'Optional. Events with a pin show on the Explore map; the rest still show in lists.'}
      </T>
      <View style={styles.actions}>
        <View style={styles.grow}>
          <Button label={value ? 'Move pin' : 'Add map pin'} kind="secondary" onPress={() => setOpen(true)} busy={busy} />
        </View>
        {value && <TextButton label="Remove pin" danger disabled={busy} onPress={() => void onChange(null)} />}
      </View>
      <FieldError text={error} />
      {open && (
        <PinModal
          initial={value}
          center={area && area in AREA_CENTERS ? AREA_CENTERS[area as Area] : null}
          venueName={venueName}
          onClose={() => setOpen(false)}
          onSave={(pin) => {
            setOpen(false);
            void onChange(pin);
          }}
        />
      )}
    </View>
  );
}

function PinModal({
  initial,
  center,
  venueName,
  onClose,
  onSave,
}: {
  initial: Pin | null;
  center: Pin | null;
  venueName: string;
  onClose: () => void;
  onSave: (pin: Pin) => void;
}) {
  const t = useNiklTheme();
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState<Pin | null>(initial);
  const outside = pin !== null && !pinInIndia(pin);
  const changed = pin !== null && (pin.lat !== initial?.lat || pin.lng !== initial?.lng);
  const Map = PinMap;
  const place = venueName.trim() || 'the venue';

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={[styles.modal, { backgroundColor: t.app, paddingTop: insets.top }]}>
        <View style={[styles.topBar, { borderBottomColor: t.hair }]}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel" style={styles.close}>
            <Icon name="close" color={t.ink} size={24} />
          </Pressable>
          <Text style={[styles.title, { color: t.ink }]} accessibilityRole="header">
            Map pin
          </Text>
        </View>
        <View style={styles.map}>{Map && <Map value={pin} center={center} onPick={setPin} />}</View>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md), borderTopColor: t.hair }]}>
          <Text style={[styles.hint, { color: outside ? t.like : t.muted }]} accessibilityLiveRegion="polite">
            {outside
              ? 'The map pin has to be in India.'
              : pin
                ? 'Pin dropped. Tap somewhere else to move it.'
                : `Tap the map where ${place} is.`}
          </Text>
          <Button label="Use this spot" onPress={() => pin && onSave(pin)} disabled={!pin || outside || !changed} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  status: { fontSize: fontSize.md + 1, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1 },
  modal: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  close: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: fontSize.lg + 1, fontWeight: '700' },
  map: { flex: 1 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  hint: { fontSize: fontSize.md, lineHeight: 20 },
});
