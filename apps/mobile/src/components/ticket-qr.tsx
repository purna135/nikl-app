import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { qrSvgPath, ticketQrPayload } from '@nikl/utils';
import { radius, space } from '@/theme';

/**
 * A ticket's QR code for the door scanner: black on white in light and dark mode alike, so every
 * scanner can read it. The drawing includes its own quiet zone; the white box adds a little more.
 */
export function TicketQr({ occurrenceId, code, size = 220 }: { occurrenceId: string; code: string; size?: number }) {
  const qr = useMemo(() => qrSvgPath(ticketQrPayload(occurrenceId, code)), [occurrenceId, code]);
  return (
    <View
      style={styles.box}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`QR code for ticket ${code.split('').join(' ')}. Show it at the entry.`}>
      <Svg width={size} height={size} viewBox={`0 0 ${qr.size} ${qr.size}`}>
        <Path d={qr.path} fill="#000000" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#FFFFFF', padding: space.xs, borderRadius: radius.md },
});
