import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon, ICONS } from '@/components/icon';
import { SheetTitle } from '@/components/sheet';
import { Button } from '@/components/ui';
import { REPORT_DETAILS_MAX, REPORT_REASONS, reportContent, type ReportReason } from '@/lib/safety';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/**
 * Reporting a Moment or a comment: reasons, an optional note, then thanks. It's a sheet's content
 * (not a sheet of its own), so the comments sheet can show it in place. Posts, stories, people and
 * clubs use the menu in safety.tsx, which works the same way.
 */
export function ReportBody({ type, id, onClose, after }: { type: 'moment' | 'comment'; id: string; onClose: () => void; after?: ReactNode }) {
  const t = useNiklTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const noun = type === 'moment' ? 'Moment' : 'comment';

  async function send() {
    if (!reason) return;
    setBusy(true);
    setProblem(null);
    const failed = await reportContent(type, id, reason, details);
    setBusy(false);
    if (failed) setProblem(failed);
    else setSent(true);
  }

  if (sent) {
    return (
      <>
        <View style={styles.thanks} accessible accessibilityLiveRegion="polite">
          <View style={[styles.ok, { backgroundColor: t.surface2 }]}>
            <Icon name={ICONS.check} size={26} />
          </View>
          <Text style={[styles.thanksTitle, { color: t.ink }]}>Thanks — Nikl will take a look.</Text>
          <Text style={[styles.thanksBody, { color: t.muted }]}>We check reports by hand. If something breaks the community guidelines, we take it down.</Text>
        </View>
        <View style={styles.actions}>
          {after}
          <Button label="Done" kind="dark" onPress={onClose} />
        </View>
      </>
    );
  }

  return (
    <>
      <SheetTitle body="Your report is private. Nikl won’t tell anyone who sent it.">{`Why are you reporting this ${noun}?`}</SheetTitle>
      <View accessibilityRole="radiogroup">
        {REPORT_REASONS.map((r) => {
          const on = reason === r.id;
          return (
            <Pressable
              key={r.id}
              onPress={() => setReason(r.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={r.hint ? `${r.label}. ${r.hint}` : r.label}
              style={({ pressed }) => [styles.reason, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
              <View style={styles.reasonText}>
                <Text style={[styles.reasonLabel, { color: t.ink }]}>{r.label}</Text>
                {r.hint ? <Text style={[styles.reasonHint, { color: t.muted }]}>{r.hint}</Text> : null}
              </View>
              <View style={[styles.radio, { borderColor: on ? t.accent : t.line }]}>{on && <View style={[styles.radioDot, { backgroundColor: t.accent }]} />}</View>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={details}
        onChangeText={setDetails}
        placeholder="Anything else Nikl should know? (optional)"
        placeholderTextColor={t.muted}
        multiline
        maxLength={REPORT_DETAILS_MAX}
        accessibilityLabel="Anything else Nikl should know? Optional"
        style={[styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.app }]}
      />
      {problem && (
        <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      )}
      <View style={styles.actions}>
        <Button label="Send report" onPress={send} disabled={!reason} busy={busy} />
        <Button label="Cancel" kind="secondary" onPress={onClose} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  reason: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touchTarget + 4, paddingHorizontal: space.sm, borderRadius: radius.md },
  reasonText: { flex: 1, paddingVertical: space.sm },
  reasonLabel: { fontSize: fontSize.md + 1, fontWeight: '600' },
  reasonHint: { fontSize: fontSize.sm, marginTop: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    minHeight: 72,
    paddingHorizontal: space.md,
    paddingTop: space.sm + 2,
    paddingBottom: space.sm,
    fontSize: fontSize.md + 1,
    textAlignVertical: 'top',
    marginTop: space.sm,
  },
  actions: { gap: space.sm, marginTop: space.md },
  error: { fontSize: fontSize.md, marginTop: space.sm },
  thanks: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  ok: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  thanksTitle: { fontSize: fontSize.lg + 1, fontWeight: '700', textAlign: 'center' },
  thanksBody: { fontSize: fontSize.md, textAlign: 'center', lineHeight: 20 },
});
