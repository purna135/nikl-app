import { useRef, useState, type ComponentRef } from 'react';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { ActivityIndicator, Image, Linking, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { Sheet, SheetRow, SheetTitle } from '@/components/sheet';
import { track } from '@/lib/analytics';
import { onDevMachine } from '@/lib/dev-host';
import { showDialog } from '@/lib/dialog';
import { categoryLook } from '@/lib/explore';
import { showFlash } from '@/lib/flash';
import { closeShare, useShareTarget, type ShareEvent } from '@/lib/share';
import { eventLink, shareEventNatively, shareText } from '@/lib/social';
import { space, useNiklTheme } from '@/theme';

/** The card is drawn at this size and saved at 3x (1080 × 1350, Instagram's portrait size). */
const CARD_W = 300;
const CARD_H = 375;

/**
 * Nikl's share sheet for an event (D18), mounted once in the root layout:
 * - a preview of the image card (poster, when, title, place, price, club and the Nikl name)
 * - Share as image (for a WhatsApp or Instagram status, or a chat), WhatsApp (the details as a
 *   message), Copy details and More (the phone's own share menu)
 * The web link is added to the text once Nikl's website is live (EXPO_PUBLIC_SITE_URL).
 */
export function ShareHost() {
  const event = useShareTarget();
  // Keep the last event while the sheet fades out.
  const [last, setLast] = useState<ShareEvent | null>(event);
  if (event !== null && event !== last) setLast(event);
  const shown = event ?? last;
  return (
    <Sheet visible={event !== null} onClose={closeShare} label="Share event">
      {shown && <ShareBody key={`${shown.slug}:${shown.eventId ?? ''}`} event={shown} />}
    </Sheet>
  );
}

function ShareBody({ event: e }: { event: ShareEvent }) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [posterReady, setPosterReady] = useState(!e.posterUrl);
  const [busy, setBusy] = useState(false);
  const url = eventLink(e.slug);
  const details = { when: e.when, place: e.place, price: e.price, club: e.club };
  const text = shareText(e.title, details, url);
  const counted = (via: string) => {
    if (e.eventId) track('link_shared', { event_id: e.eventId, via, with_link: url !== null });
  };

  const shareImage = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      if (!card.current) throw new Error('not drawn');
      const file = await captureRef(card.current, { format: 'png', quality: 1, result: 'tmpfile', width: CARD_W * 3.6, height: CARD_H * 3.6 });
      counted('image');
      closeShare();
      await Sharing.shareAsync(file, { mimeType: 'image/png', dialogTitle: e.title, UTI: 'public.png' });
    } catch {
      showDialog('Couldn’t make the image', 'Try again, or share the details instead.');
    } finally {
      setBusy(false);
    }
  };
  const whatsapp = () => {
    counted('whatsapp');
    closeShare();
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`).catch(() => showDialog('Couldn’t open WhatsApp', 'Try More instead.'));
  };
  const copy = async () => {
    await Clipboard.setStringAsync(text);
    counted('copy');
    closeShare();
    showFlash(url ? 'Link and details copied' : 'Details copied');
  };
  const more = () => {
    closeShare();
    shareEventNatively(e.title, e.slug, e.eventId, details);
  };

  return (
    <>
      <SheetTitle>Share this event</SheetTitle>
      <View style={styles.previewWrap}>
        <ShareCard cardRef={card} event={e} onPosterReady={() => setPosterReady(true)} />
      </View>
      <SheetRow
        icon="image-outline"
        label={busy ? 'Making the image…' : 'Share as image'}
        sub={posterReady ? 'For your status, a story or a chat' : 'Getting the poster ready…'}
        onPress={posterReady ? shareImage : () => {}}
      />
      <SheetRow icon="logo-whatsapp" label="WhatsApp" sub="Send the details to a friend or a group" onPress={whatsapp} />
      <SheetRow icon="copy-outline" label={url ? 'Copy link' : 'Copy details'} onPress={() => void copy()} />
      <SheetRow icon="ellipsis-horizontal" label="More" sub="Your phone’s share options" onPress={more} />
      {busy && <ActivityIndicator style={styles.busy} />}
    </>
  );
}

/**
 * The image card: dark, the poster on top fading into the details, Nikl's name at the bottom.
 * Plain React Native Image (not expo-image) so it's captured reliably.
 */
function ShareCard({ cardRef, event: e, onPosterReady }: { cardRef: React.RefObject<ComponentRef<typeof View> | null>; event: ShareEvent; onPosterReady: () => void }) {
  const t = useNiklTheme();
  const look = categoryLook(e.category ?? 'other');
  const poster = e.posterUrl ? onDevMachine(e.posterUrl) : null;
  return (
    <View ref={cardRef} collapsable={false} style={styles.card}>
      <View style={[styles.posterBox, { backgroundColor: poster ? '#1C1C21' : t.tints[look.tint] }]}>
        {poster ? (
          <>
            <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={18} onLoad={onPosterReady} onError={onPosterReady} />
            <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="contain" />
          </>
        ) : (
          <Text style={styles.emoji}>{look.emoji}</Text>
        )}
        <View style={styles.fade} />
      </View>
      <View style={styles.details}>
        {e.when ? (
          <Text style={[styles.when, { color: '#FF5C93' }]} numberOfLines={1}>
            {e.when}
          </Text>
        ) : null}
        <Text style={styles.title} numberOfLines={2}>
          {e.title}
        </Text>
        {e.place ? (
          <Text style={styles.meta} numberOfLines={1}>
            {e.place}
          </Text>
        ) : null}
        <View style={styles.row}>
          {e.price ? (
            <View style={styles.price}>
              <Text style={styles.priceText}>{e.price}</Text>
            </View>
          ) : null}
          {e.club ? (
            <Text style={[styles.meta, styles.shrink]} numberOfLines={1}>
              by {e.club}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.footer}>
        <View style={styles.brand}>
          <Text style={styles.wordmark}>Nikl</Text>
          <View style={styles.dot} />
        </View>
        <Text style={styles.footerText}>Find it on Nikl</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  previewWrap: { alignItems: 'center', paddingVertical: space.sm },
  busy: { marginTop: space.sm },
  card: { width: CARD_W, height: CARD_H, borderRadius: 18, overflow: 'hidden', backgroundColor: '#111114' },
  posterBox: { height: CARD_H * 0.56, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  emoji: { fontSize: 72 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 60, backgroundImage: 'linear-gradient(180deg, rgba(17,17,20,0) 0%, rgba(17,17,20,1) 100%)' },
  details: { flex: 1, paddingHorizontal: 16, paddingTop: 4, gap: 4 },
  when: { fontSize: 12.5, fontWeight: '800', letterSpacing: 0.2 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', letterSpacing: -0.3, lineHeight: 24 },
  meta: { color: 'rgba(255,255,255,0.72)', fontSize: 12.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  price: { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  priceText: { color: '#111114', fontSize: 12.5, fontWeight: '800' },
  shrink: { flexShrink: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 14 },
  brand: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  wordmark: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#E91E63', marginBottom: 5 },
  footerText: { color: 'rgba(255,255,255,0.72)', fontSize: 11.5, fontWeight: '600' },
});
