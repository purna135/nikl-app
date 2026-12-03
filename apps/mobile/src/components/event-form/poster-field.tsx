import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { PosterTile } from '@/components/event-card';
import { Button, T } from '@/components/ui';
import { explainPickProblem, pickPhotos } from '@/lib/media';
import { OrganizerError, uploadPoster } from '@/lib/organizer';
import { radius, space, useNiklTheme } from '@/theme';
import { FieldError, TextButton } from './form-bits';

/**
 * The event poster: pick one photo, it uploads straight away (shrunk) and its address goes into the
 * form. The database only accepts posters from your own uploads.
 */
export function PosterField({
  userId,
  value,
  category,
  onChange,
  onBusy,
}: {
  userId: string;
  value: string | null;
  category: string | null;
  onChange: (url: string | null) => void;
  /** Told while a poster uploads, so the form can wait before saving. */
  onBusy?: (busy: boolean) => void;
}) {
  const t = useNiklTheme();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function pick() {
    if (busy) return;
    const result = await pickPhotos(1);
    if (result.status !== 'picked') return explainPickProblem(result);
    const photo = result.photos[0];
    if (!photo) return;
    setBusy(true);
    onBusy?.(true);
    setProblem(null);
    try {
      onChange(await uploadPoster(userId, photo));
    } catch (e) {
      setProblem(e instanceof OrganizerError ? e.message : 'The poster didn’t upload. Check your connection and try again.');
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  return (
    <View style={styles.row}>
      <View>
        <PosterTile posterUrl={value} category={category ?? 'social'} emojiSize={28} style={[styles.poster, { borderColor: t.line }]} label={value ? 'Event poster' : undefined} />
        {busy && (
          <View style={[styles.busy, { backgroundColor: 'rgba(0,0,0,0.35)' }]}>
            <ActivityIndicator color="#FFFFFF" accessibilityLabel="Uploading the poster" />
          </View>
        )}
      </View>
      <View style={styles.side}>
        <T variant="small">A tall photo works best (4:5, like Instagram). It’s the first thing people see.</T>
        <Button label={value ? 'Change poster' : 'Add poster'} kind="secondary" onPress={pick} disabled={busy} />
        {value && !busy ? <TextButton label="Remove poster" danger onPress={() => onChange(null)} /> : null}
        <FieldError text={problem} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  poster: { width: 112, aspectRatio: 4 / 5, borderRadius: radius.md, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  side: { flex: 1, gap: space.sm, alignItems: 'stretch' },
});
