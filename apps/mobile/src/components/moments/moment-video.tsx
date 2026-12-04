import { useEffect, useState } from 'react';
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { fontSize, space } from '@/theme';

/** Kept outside the component: the player is a native object we tell what to do. */
function apply(player: VideoPlayer, play: boolean, muted: boolean) {
  player.muted = muted;
  if (play) player.play();
  else player.pause();
}

/**
 * One Moment's video (HLS from the video service). Only the visible Moment and its neighbours mount
 * this, so at most three players are alive, which keeps cheap phones happy. It loops, starts muted,
 * and shows the thumbnail (or a dark screen) until the first frame is on screen.
 */
export function MomentVideo({
  uri,
  thumbnail,
  play,
  muted,
  bottomInset,
}: {
  uri: string;
  thumbnail: string | null;
  play: boolean;
  muted: boolean;
  /** Where the page's content ends (above the tab bar): the progress line sits there. */
  bottomInset: number;
}) {
  const player = useVideoPlayer({ uri, contentType: 'hls' }, (p) => {
    p.loop = true;
    p.muted = true;
    // Four times a second is enough for a thin progress line.
    p.timeUpdateEventInterval = 0.25;
  });
  const [shown, setShown] = useState(false);
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { currentTime } = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const progress = player.duration > 0 ? Math.min(1, currentTime / player.duration) : 0;

  useEffect(() => {
    apply(player, play, muted);
  }, [player, play, muted]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls={false}
        // Several videos in a scrolling list: a TextureView keeps each one inside its own page on Android.
        surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
        onFirstFrameRender={() => setShown(true)}
        accessible={false}
      />
      {!shown && <MomentPoster thumbnail={thumbnail} busy={play && status !== 'error'} />}
      {shown && (
        <View style={[styles.track, { bottom: bottomInset }]}>
          <View style={[styles.progress, { width: `${progress * 100}%` }]} />
        </View>
      )}
      {status === 'error' && (
        <View style={styles.center}>
          <Text style={styles.error}>This video can’t play right now.</Text>
        </View>
      )}
    </View>
  );
}

/** The thumbnail (or a dark screen) shown before a video plays, with a quiet spinner while it loads. */
export function MomentPoster({ thumbnail, busy }: { thumbnail: string | null; busy: boolean }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.poster]} pointerEvents="none">
      {thumbnail ? <Image source={{ uri: thumbnail }} style={StyleSheet.absoluteFill} contentFit="contain" recyclingKey={thumbnail} cachePolicy="memory-disk" /> : null}
      {busy && (
        <View style={styles.center}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  poster: { backgroundColor: '#0B0B0D' },
  track: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  progress: { height: 2, backgroundColor: '#FFFFFF' },
  center: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  error: { color: '#FFFFFF', fontSize: fontSize.md, textAlign: 'center' },
});
