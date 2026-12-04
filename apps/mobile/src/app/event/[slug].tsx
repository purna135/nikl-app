import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Animated, Linking, Pressable, type ScrollViewInstance, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { eventDateParts, formatEventDay, formatEventTime, formatEventWhen, formatPaise } from '@nikl/utils';
import { CommentsSheet } from '@/components/comments/comments-sheet';
import { PosterTile } from '@/components/event-card';
import { openClub, openPerson } from '@/components/feed';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { ContentMenu, useContentMenu } from '@/components/safety';
import { ClubAvatar, FollowButton, PersonAvatar, VerifiedTick } from '@/components/social';
import { Button, EmptyState, goBack, IconAction, T } from '@/components/ui';
import { SpotOpenedNote, WaitlistBox } from '@/components/waitlist';
import { recordEventView, track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { commentsLabel, shortAgo, type CommentTarget } from '@/lib/comments';
import { onDevMachine } from '@/lib/dev-host';
import { useEventEngagement } from '@/lib/event-engagement';
import { spotsLabel, upcomingDates, useEventDetail, type EventDate, type EventDetail } from '@/lib/event-detail';
import { useCommentPreview, useFriendsGoing, useHostClub } from '@/lib/event-page';
import { categoryLook } from '@/lib/explore';
import { adjustCount, shareEvent, useSavedEventIds, useSocial } from '@/lib/social';
import { isFull, spotOffered, useWaitlistStatuses, waitingLabel, type WaitlistStatus } from '@/lib/waitlist';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? '';
const BAR_HEIGHT = 52;

/**
 * One event (founder, 4 Dec 2026; D13). The poster fills the top with round buttons over it (back,
 * share, save, ⋯); a bar with the title fades in as you scroll. Then:
 * - category, title and the club
 * - like / comment / share, and which friends are going
 * - the key facts (when, where, price) as tappable rows
 * - about, dates and tickets, a map of the venue, the latest comments, and the host club with Follow
 * - "Share to your plans"
 * The price and Book / RSVP stay at the bottom.
 */
export default function EventScreen() {
  const t = useNiklTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { status, event, loadedAt, retry } = useEventDetail(slug);

  // One view each time this screen opens (the database counts one per phone per day for the club).
  const eventId = event?.id ?? null;
  useEffect(() => {
    if (!eventId) return;
    recordEventView(eventId);
    track('event_viewed', { event_id: eventId });
  }, [eventId]);

  if (status === 'ready' && event && loadedAt) return <EventBody event={event} now={loadedAt} />;

  let body;
  if (status === 'loading') {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={t.muted} accessibilityLabel="Loading event" />
      </View>
    );
  } else {
    const message =
      status === 'offline'
        ? { emoji: '🔌', title: 'Not connected yet', body: 'This copy of the app isn’t linked to Nikl’s server yet.' }
        : status === 'error'
          ? { emoji: '📡', title: 'Couldn’t load this event', body: 'Check your internet connection and try again.' }
          : { emoji: '🔍', title: 'We couldn’t find this event', body: 'It may have finished, or the club took it down.' };
    body = (
      <View style={styles.pad}>
        <EmptyState
          {...message}
          action={status === 'error' ? { label: 'Try again', onPress: retry } : { label: 'Browse events', onPress: () => router.navigate('/explore') }}
        />
      </View>
    );
  }
  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.plainBar}>
        <IconAction icon={ICONS.back} size={26} label="Go back" onPress={() => goBack('/')} />
      </View>
      {body}
    </SafeAreaView>
  );
}

/** A round button over the poster (dark, so it reads on any picture). */
function FloatingButton({ icon, label, onPress, on, color }: { icon: IconName; label: string; onPress: () => void; on?: boolean; color?: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole={on === undefined ? 'button' : 'togglebutton'}
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { checked: on }}
      style={({ pressed }) => [styles.floating, { opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={21} color={color ?? '#FFFFFF'} />
    </Pressable>
  );
}

/** A key fact: an icon in a soft square, a bold line and a quiet line, tappable when it leads somewhere. */
function FactRow({ icon, title, sub, action, onPress, label }: { icon: IconName; title: string; sub?: string | null; action?: string; onPress?: () => void; label?: string }) {
  const t = useNiklTheme();
  const inner = (
    <>
      <View style={[styles.factIcon, { backgroundColor: t.surface2 }]}>
        <Icon name={icon} size={20} color={t.ink} />
      </View>
      <View style={styles.factText}>
        <Text style={[styles.factTitle, { color: t.ink }]}>{title}</Text>
        {sub ? <Text style={[styles.factSub, { color: t.muted }]}>{sub}</Text> : null}
      </View>
      {action ? <Text style={[styles.factAction, { color: t.accent }]}>{action}</Text> : onPress ? <Icon name={ICONS.chevron} size={18} color={t.muted} /> : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.fact} accessible accessibilityLabel={[title, sub].filter(Boolean).join(', ')}>
        {inner}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? [title, sub, action].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.fact, { opacity: pressed ? 0.7 : 1 }]}>
      {inner}
    </Pressable>
  );
}

function SectionTitle({ children, right }: { children: string; right?: { label: string; onPress: () => void } }) {
  const t = useNiklTheme();
  return (
    <View style={styles.sectionHead}>
      <T variant="heading" accessibilityRole="header">
        {children}
      </T>
      {right && (
        <Pressable onPress={right.onPress} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.link, { color: t.accent }]}>{right.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** "₹299", "From ₹199" or "Free", from the upcoming dates' ticket types. */
function priceFrom(dates: EventDate[]): string {
  const prices = dates.flatMap((d) => d.ticket_tiers.map((tier) => tier.price_paise));
  if (prices.length === 0) return 'Free';
  const lowest = Math.min(...prices);
  if (lowest === 0 && prices.every((p) => p === 0)) return 'Free';
  return prices.some((p) => p !== lowest) ? `From ${formatPaise(lowest)}` : formatPaise(lowest);
}

/** "7:00 PM – 10:00 PM", or just the start. */
function timeRange(date: EventDate): string {
  return date.ends_at ? `${formatEventTime(date.starts_at)} – ${formatEventTime(date.ends_at)}` : formatEventTime(date.starts_at);
}

const ABOUT_LINES = 6;

function EventBody({ event, now }: { event: EventDetail; now: Date }) {
  const t = useNiklTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const dark = useColorScheme() === 'dark';
  const { loading: authLoading, session } = useAuth();
  const look = categoryLook(event.category);
  const dates = upcomingDates(event, now);
  const venue = event.venues;
  const club = event.clubs;
  const hasPin = venue?.lat != null && venue?.lng != null;
  const social = useSocial();
  const saves = useSavedEventIds();
  const saved = social.isSaved(event.id, saves.data?.has(event.id) ?? false, saves.fetchedAt);
  const menu = useContentMenu();
  // Events are posts too (P51).
  const engagement = useEventEngagement([event.id]);
  const counts = engagement.view(event.id);
  const friends = useFriendsGoing(event.id);
  const host = useHostClub(club?.id);
  const preview = useCommentPreview(event.id);
  const following = club ? social.isFollowing(club.id, host.data?.following ?? false, host.fetchedAt) : false;
  const followers = host.data ? adjustCount(host.data.followers, host.data.following, following) : null;
  const [aboutOpen, setAboutOpen] = useState(false);
  const [aboutLong, setAboutLong] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [scrollY] = useState(() => new Animated.Value(0));
  const [datesY, setDatesY] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);

  // A comment notice opens the event with its comments showing ("?comments=1").
  const { comments: openWithComments } = useLocalSearchParams<{ comments?: string }>();
  const [commentsOn, setCommentsOn] = useState<CommentTarget | null>(openWithComments === '1' ? { kind: 'event', id: event.id } : null);
  const openComments = () => setCommentsOn({ kind: 'event', id: event.id });
  const closeComments = () => {
    setCommentsOn(null);
    void preview.refresh();
  };

  const price = priceFrom(dates);
  const next = dates[0] ?? null;
  const share = () =>
    shareEvent(event.title, event.slug, event.id, {
      when: next ? formatEventWhen(next.starts_at) + (dates.length > 1 ? ` (+${dates.length - 1} more)` : '') : null,
      place: [venue?.name, venue?.area].filter(Boolean).join(', ') || null,
      price,
      club: club?.name ?? null,
      posterUrl: event.poster_url,
      category: event.category,
    });

  // "Your plans": share this event as a 24-hour story (needs a login, and an upcoming date).
  const shareToPlans = () => {
    if (authLoading) return;
    if (!session) router.push('/login');
    else router.push({ pathname: '/create/plan', params: { event: event.id } });
  };

  // Free events with free ticket types take an RSVP (a free booking); events without ticket types need nothing.
  const noTickets = dates.length > 0 && dates.every((d) => d.ticket_tiers.length === 0);
  const allFree = dates.every((d) => d.ticket_tiers.every((tier) => tier.price_paise === 0));
  const book = (dateId?: string) => {
    if (authLoading) return;
    if (!session) router.push('/login');
    else router.push({ pathname: '/book/[slug]', params: dateId ? { slug: event.slug, date: dateId } : { slug: event.slug } });
  };

  // Full dates get a waitlist instead of Book. With one date it's right here; with several, the
  // Book screen picks the date.
  const waitlist = useWaitlistStatuses(dates.filter((d) => d.ticket_tiers.length > 0).map((d) => d.id));
  const statuses = waitlist.data ?? {};
  const only = dates.length === 1 ? dates[0] : null;
  const onlyStatus = only ? statuses[only.id] : undefined;
  const allFull = dates.length > 0 && dates.every((d) => isFull(d, statuses[d.id], now));
  const offered = dates.find((d) => spotOffered(statuses[d.id]));
  const nextSpots = next ? (isFull(next, statuses[next.id], now) ? 'Full · join the waitlist' : spotsLabel(next.capacity, next.seats_taken)) : null;

  const openMaps = () => {
    if (!venue || venue.lat == null || venue.lng == null) return;
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${venue.lat},${venue.lng}`).catch(() =>
      showDialog('Couldn’t open Maps', 'Try searching for the venue in your maps app.'),
    );
  };

  // The poster: tall enough to see, never more than about half the screen.
  const heroHeight = Math.round(Math.min(width * (event.poster_url ? 1.25 : 0.62), height * 0.56));
  const barFade = scrollY.interpolate({ inputRange: [heroHeight - insets.top - BAR_HEIGHT - 60, heroHeight - insets.top - BAR_HEIGHT], outputRange: [0, 1], extrapolate: 'clamp' });
  const mapWidth = Math.min(Math.round(width - space.lg * 2), 640);
  const mapUrl =
    hasPin && MAPBOX_TOKEN && !mapFailed
      ? `https://api.mapbox.com/styles/v1/mapbox/${dark ? 'dark-v11' : 'light-v11'}/static/pin-l+${t.accent.replace('#', '')}(${venue!.lng},${venue!.lat})/${venue!.lng},${venue!.lat},14.5,0/${mapWidth}x170@2x?access_token=${encodeURIComponent(MAPBOX_TOKEN)}`
      : null;
  const going = next ? next.seats_taken : 0;
  const friendsData = friends.data;
  const tags = [look.emoji + ' ' + look.name, event.women_only ? 'Women only' : null, event.age_limit ? `${event.age_limit}+` : null].filter(
    (x): x is string => Boolean(x),
  );

  return (
    <View style={[styles.screen, { backgroundColor: t.app }]}>
      <Animated.ScrollView
        ref={scroller}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: space.xl }}>
        {/* The poster on a blurred copy of itself, so any shape of poster fills the top. */}
        <View style={[styles.hero, { height: heroHeight, backgroundColor: t.surface2 }]}>
          {event.poster_url ? (
            <Image source={{ uri: onDevMachine(event.poster_url) }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={28} cachePolicy="memory-disk" accessible={false} />
          ) : null}
          <PosterTile
            posterUrl={event.poster_url}
            category={event.category}
            contentFit="contain"
            emojiSize={72}
            label={event.poster_url ? `Poster for ${event.title}` : undefined}
            style={[StyleSheet.absoluteFill, { backgroundColor: event.poster_url ? 'transparent' : t.tints[look.tint] }]}
          />
        </View>

        <View style={styles.content}>
          <View style={styles.tags}>
            {tags.map((tag) => (
              <View key={tag} style={[styles.tag, { backgroundColor: t.surface2 }]}>
                <Text style={[styles.tagText, { color: t.ink }]}>{tag}</Text>
              </View>
            ))}
          </View>
          <T variant="title" accessibilityRole="header" style={styles.title}>
            {event.title}
          </T>
          {club && (
            <Pressable
              onPress={() => openClub(club.handle)}
              accessibilityRole="button"
              accessibilityLabel={`By ${club.name}${club.verified ? ', verified' : ''}`}
              accessibilityHint="Opens the club’s profile"
              style={({ pressed }) => [styles.byline, { opacity: pressed ? 0.7 : 1 }]}>
              <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category ?? event.category} size={24} />
              <Text style={[styles.bylineText, { color: t.muted }]} numberOfLines={1}>
                by <Text style={{ color: t.ink, fontWeight: '700' }}>{club.name}</Text>
              </Text>
              {club.verified && <VerifiedTick size={14} />}
            </Pressable>
          )}

          {/* Like, comment, share; then likes and who's going. */}
          <View>
            <View style={styles.actions}>
              <IconAction
                icon={counts.liked ? ICONS.liked : ICONS.like}
                size={26}
                color={counts.liked ? t.like : t.ink}
                label="Like"
                on={counts.liked}
                onPress={counts.toggleLike}
              />
              <IconAction icon={ICONS.comment} size={25} label="Comments" onPress={openComments} />
              <IconAction icon={ICONS.share} size={25} label="Share" onPress={share} />
            </View>
            {(counts.likes > 0 || counts.comments > 0) && (
              <View style={styles.countsRow}>
                {counts.likes > 0 && (
                  <Text style={[styles.countText, { color: t.ink }]}>
                    {counts.likes.toLocaleString('en-IN')} {counts.likes === 1 ? 'like' : 'likes'}
                  </Text>
                )}
                {counts.comments > 0 && (
                  <Pressable onPress={openComments} accessibilityRole="button" hitSlop={8}>
                    <Text style={[styles.small, { color: t.muted }]}>View {commentsLabel(counts.comments)}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>

          {friendsData && friendsData.total > 0 ? (
            <View style={styles.friends} accessible accessibilityLabel={friendsLine(friendsData.friends.map((f) => f.name), friendsData.total, going)}>
              <View style={styles.faces}>
                {friendsData.friends.map((f, i) => (
                  <View key={f.user_id} style={[styles.face, { marginLeft: i === 0 ? 0 : -10, borderColor: t.app }]}>
                    <PersonAvatar name={f.name} avatarUrl={f.avatar_url} seed={f.user_id} size={26} />
                  </View>
                ))}
              </View>
              <Text style={[styles.small, styles.shrink, { color: t.ink }]} numberOfLines={2}>
                {friendsLine(friendsData.friends.map((f) => f.name), friendsData.total, going)}
              </Text>
            </View>
          ) : null}

          {/* The key facts. */}
          <View style={[styles.facts, { backgroundColor: t.surface, borderColor: t.hair }]}>
            {next ? (
              <FactRow
                icon={ICONS.calendar}
                title={formatEventDay(next.starts_at)}
                sub={timeRange(next)}
                action={dates.length > 1 ? `+${dates.length - 1} more` : undefined}
                onPress={dates.length > 1 ? () => scroller.current?.scrollTo({ y: Math.max(0, datesY - insets.top - BAR_HEIGHT), animated: true }) : undefined}
                label={dates.length > 1 ? `${formatEventDay(next.starts_at)}, ${timeRange(next)}. ${dates.length - 1} more dates` : undefined}
              />
            ) : (
              <FactRow icon={ICONS.calendar} title="No upcoming dates" sub="Check back later" />
            )}
            <View style={[styles.factLine, { backgroundColor: t.hair }]} />
            {venue ? (
              <FactRow
                icon={ICONS.place}
                title={venue.name}
                sub={[venue.address, venue.area].filter(Boolean).join(', ') || null}
                onPress={hasPin ? openMaps : undefined}
                label={hasPin ? `${venue.name}. Opens directions in Maps` : undefined}
              />
            ) : (
              <FactRow icon={ICONS.place} title="Venue to be announced" sub="The club will share it soon" />
            )}
            {!noTickets && dates.length > 0 && (
              <>
                <View style={[styles.factLine, { backgroundColor: t.hair }]} />
                <FactRow icon={ICONS.ticket} title={price} sub={[nextSpots, going > 0 ? `${going.toLocaleString('en-IN')} going` : null].filter(Boolean).join(' · ') || null} />
              </>
            )}
            {noTickets && (
              <>
                <View style={[styles.factLine, { backgroundColor: t.hair }]} />
                <FactRow icon={ICONS.ticket} title="Free entry" sub="No booking needed, just turn up" />
              </>
            )}
          </View>

          {event.description ? (
            <View style={styles.section}>
              <SectionTitle>About</SectionTitle>
              <Text
                style={[styles.about, { color: t.ink }]}
                numberOfLines={aboutOpen ? undefined : ABOUT_LINES}
                onTextLayout={(e) => {
                  if (!aboutOpen && e.nativeEvent.lines.length >= ABOUT_LINES) setAboutLong(true);
                }}>
                {event.description}
              </Text>
              {aboutLong && !aboutOpen && (
                <Pressable onPress={() => setAboutOpen(true)} hitSlop={10} accessibilityRole="button" style={styles.readMore}>
                  <Text style={[styles.link, { color: t.ink }]}>Read more</Text>
                </Pressable>
              )}
            </View>
          ) : null}

          {dates.length > 0 && (dates.length > 1 || dates.some((d) => d.ticket_tiers.length > 1)) && (
            <View style={styles.section} onLayout={(e) => setDatesY(e.nativeEvent.layout.y + heroHeight)}>
              <SectionTitle>{dates.length > 1 ? 'Dates and tickets' : 'Tickets'}</SectionTitle>
              {dates.map((d) => (
                <DateCard key={d.id} date={d} status={statuses[d.id]} full={isFull(d, statuses[d.id], now)} />
              ))}
            </View>
          )}

          {mapUrl && (
            <View style={styles.section}>
              <SectionTitle right={{ label: 'Directions', onPress: openMaps }}>Location</SectionTitle>
              <Pressable onPress={openMaps} accessibilityRole="button" accessibilityLabel={`Map of ${venue?.name ?? 'the venue'}. Opens directions in Maps`}>
                <Image
                  source={{ uri: mapUrl }}
                  style={[styles.map, { backgroundColor: t.surface2 }]}
                  contentFit="cover"
                  transition={150}
                  cachePolicy="memory-disk"
                  onError={() => setMapFailed(true)}
                />
              </Pressable>
            </View>
          )}

          <View style={styles.section}>
            <SectionTitle right={counts.comments > 2 ? { label: 'View all', onPress: openComments } : undefined}>
              {counts.comments > 0 ? `Comments · ${counts.comments.toLocaleString('en-IN')}` : 'Comments'}
            </SectionTitle>
            {(preview.data ?? []).map((c) => (
              <View key={c.comment_id} style={styles.comment}>
                <Pressable onPress={() => c.username && openPerson(c.username)} accessibilityRole="button" accessibilityLabel={c.name ?? c.username ?? 'Someone'}>
                  <PersonAvatar name={c.name ?? c.username ?? '?'} avatarUrl={c.avatar_url} seed={c.user_id} size={32} />
                </Pressable>
                <View style={styles.commentText}>
                  <Text style={[styles.small, { color: t.ink }]}>
                    <Text style={{ fontWeight: '700' }}>{c.username ?? c.name}</Text>
                    {'  '}
                    <Text style={{ color: t.muted }}>{shortAgo(c.created_at, now.getTime())}</Text>
                  </Text>
                  <Text style={[styles.commentBody, { color: t.ink }]} numberOfLines={3}>
                    {c.body}
                  </Text>
                </View>
              </View>
            ))}
            <Pressable
              onPress={openComments}
              accessibilityRole="button"
              accessibilityLabel="Add a comment"
              style={({ pressed }) => [styles.addComment, { backgroundColor: t.surface2, opacity: pressed ? 0.75 : 1 }]}>
              <Text style={[styles.small, { color: t.muted }]}>{counts.comments > 0 ? 'Add a comment…' : 'Ask a question or say you’re going…'}</Text>
            </Pressable>
          </View>

          {club && (
            <View style={styles.section}>
              <SectionTitle>Hosted by</SectionTitle>
              <View style={[styles.host, { backgroundColor: t.surface, borderColor: t.hair }]}>
                <Pressable
                  onPress={() => openClub(club.handle)}
                  accessibilityRole="button"
                  accessibilityLabel={`${club.name}${club.verified ? ', verified' : ''}${followers !== null ? `, ${followers} followers` : ''}`}
                  accessibilityHint="Opens the club’s profile"
                  style={({ pressed }) => [styles.hostClub, { opacity: pressed ? 0.7 : 1 }]}>
                  <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category ?? event.category} size={48} />
                  <View style={styles.shrink}>
                    <View style={styles.row}>
                      <Text style={[styles.hostName, { color: t.ink }]} numberOfLines={1}>
                        {club.name}
                      </Text>
                      {club.verified && <VerifiedTick size={14} />}
                    </View>
                    <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
                      {[`@${club.handle}`, followers !== null ? `${followers.toLocaleString('en-IN')} ${followers === 1 ? 'follower' : 'followers'}` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </Pressable>
                <FollowButton following={following} name={club.name} size="sm" onPress={() => social.setFollow(club.id, !following)} />
              </View>
            </View>
          )}

          {dates.length > 0 && <Button label="Share to your plans" kind="secondary" onPress={shareToPlans} />}
        </View>
      </Animated.ScrollView>

      {/* The bar: buttons float over the poster, then a solid bar with the title fades in. */}
      <View style={[styles.bar, { paddingTop: insets.top, height: insets.top + BAR_HEIGHT }]} pointerEvents="box-none">
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.barFill, { backgroundColor: t.app, borderBottomColor: t.hair, opacity: barFade }]} />
        <FloatingButton icon={ICONS.back} label="Go back" onPress={() => goBack('/')} />
        <Animated.Text style={[styles.barTitle, { color: t.ink, opacity: barFade }]} numberOfLines={1} accessible={false}>
          {event.title}
        </Animated.Text>
        <FloatingButton icon={ICONS.share} label="Share" onPress={share} />
        <FloatingButton icon={saved ? ICONS.saved : ICONS.save} label="Save event" on={saved} onPress={() => social.setSave(event.id, !saved)} />
        <FloatingButton icon={ICONS.more} label="More options" onPress={() => menu.open({ type: 'event', id: event.id, mine: false, person: null })} />
      </View>

      <SafeAreaView edges={['bottom']} style={[styles.footer, { backgroundColor: t.app, borderTopColor: t.hair }]}>
        {dates.length === 0 ? (
          <Button label="No upcoming dates" onPress={() => {}} disabled />
        ) : noTickets ? (
          <T variant="muted" style={styles.footerNote}>
            Free entry. No booking needed, just turn up.
          </T>
        ) : only && onlyStatus && allFull ? (
          <WaitlistBox occurrenceId={only.id} eventId={event.id} status={onlyStatus} onChanged={waitlist.refresh} />
        ) : (
          <View style={styles.footerStack}>
            {offered && <SpotOpenedNote />}
            <View style={styles.footerRow}>
              <View style={styles.footerText}>
                <Text style={[styles.footerPrice, { color: t.ink }]} numberOfLines={1}>
                  {price}
                </Text>
                {next && (
                  <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
                    {`${formatEventDay(next.starts_at)} · ${formatEventTime(next.starts_at)}`}
                  </Text>
                )}
              </View>
              <View style={styles.footerButton}>
                <Button label={allFull ? 'Join the waitlist' : allFree ? 'RSVP' : 'Book'} onPress={() => book(allFull ? undefined : offered?.id)} />
              </View>
            </View>
          </View>
        )}
      </SafeAreaView>
      <CommentsSheet target={commentsOn} onClose={closeComments} onCount={engagement.setCommentCount} />
      <ContentMenu target={menu.target} onClose={menu.close} />
    </View>
  );
}

/** "Riya is going", "Riya and Sam are going", "Riya, Sam and 4 other friends are going". */
function friendsLine(names: string[], total: number, going: number): string {
  const first = names.map((n) => n.split(' ')[0]);
  const others = total - first.length;
  let text: string;
  if (others > 0) text = `${first.join(', ')} and ${others} other ${others === 1 ? 'friend' : 'friends'} are going`;
  else if (first.length === 1) text = `${first[0]} is going`;
  else text = `${first.slice(0, -1).join(', ')} and ${first[first.length - 1]} are going`;
  const rest = Math.max(0, going - total);
  return rest > 0 ? `${text} · ${rest.toLocaleString('en-IN')} more` : text;
}

/** Your place on a date's waitlist, how many are waiting, or that a spot opened up for you. */
function waitlistLine(status: WaitlistStatus | undefined, full: boolean): string | null {
  if (!status) return null;
  if (spotOffered(status)) return 'A spot opened up. Book it now';
  if (!full) return null;
  if (status.my_position !== null) return `You’re #${status.my_position} on the waitlist`;
  return waitingLabel(status.waiting);
}

/** One date: a calendar tile, its time, spots and ticket types. */
function DateCard({ date, status, full }: { date: EventDate; status: WaitlistStatus | undefined; full: boolean }) {
  const t = useNiklTheme();
  const spots = full ? 'Full' : spotsLabel(date.capacity, date.seats_taken);
  const line = waitlistLine(status, full);
  const d = eventDateParts(date.starts_at);
  return (
    <View style={[styles.dateCard, { borderColor: t.hair, backgroundColor: t.surface }]}>
      <View style={styles.dateHead}>
        <View style={[styles.dateTile, { backgroundColor: t.surface2 }]} accessible={false}>
          <Text style={[styles.dateTop, { color: t.accent }]}>{d.weekday.toUpperCase()}</Text>
          <Text style={[styles.dateDay, { color: t.ink }]}>{d.day}</Text>
          <Text style={[styles.dateBottom, { color: t.muted }]}>{d.month}</Text>
        </View>
        <View style={styles.shrink}>
          <Text style={[styles.factTitle, { color: t.ink }]}>{timeRange(date)}</Text>
          {spots && <Text style={[styles.small, { color: spots === 'Full' ? t.warn : t.muted, fontWeight: '600' }]}>{spots}</Text>}
          {line && <Text style={[styles.small, { color: t.ink, fontWeight: '600' }]}>{line}</Text>}
        </View>
      </View>
      {date.ticket_tiers.length === 0 ? (
        <T variant="muted">Free entry</T>
      ) : (
        date.ticket_tiers.map((tier) => {
          const soldOut = tier.quantity !== null && tier.sold >= tier.quantity;
          return (
            <View key={`${tier.position}-${tier.name}`} style={[styles.tierRow, { borderTopColor: t.hair }]}>
              <T variant="muted" style={{ flex: 1 }}>
                {tier.name}
              </T>
              <T style={{ fontWeight: '700', color: soldOut ? t.muted : t.ink }}>{soldOut ? 'Sold out' : formatPaise(tier.price_paise)}</T>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  plainBar: { paddingHorizontal: space.sm, paddingVertical: space.xs, flexDirection: 'row' },
  hero: { width: '100%', overflow: 'hidden' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  barFill: { borderBottomWidth: StyleSheet.hairlineWidth },
  barTitle: { flex: 1, fontSize: fontSize.md + 1, fontWeight: '700' },
  floating: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.42)' },
  content: { paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.lg },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  tag: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 5 },
  tagText: { fontSize: fontSize.sm, fontWeight: '600' },
  title: { marginTop: -space.xs },
  byline: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget - 8, alignSelf: 'flex-start', marginTop: -space.sm },
  bylineText: { fontSize: fontSize.md, flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', marginLeft: -space.sm, marginTop: -space.sm },
  countsRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  countText: { fontSize: fontSize.md, fontWeight: '700' },
  friends: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: -space.xs },
  faces: { flexDirection: 'row' },
  face: { borderWidth: 2, borderRadius: 16 },
  facts: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.md },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: touchTarget },
  factIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  factText: { flex: 1, minWidth: 0, gap: 2 },
  factTitle: { fontSize: fontSize.md, fontWeight: '700' },
  factSub: { fontSize: fontSize.sm },
  factAction: { fontSize: fontSize.sm, fontWeight: '700' },
  factLine: { height: StyleSheet.hairlineWidth, marginLeft: 40 + space.md },
  section: { gap: space.md, marginTop: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { fontSize: fontSize.sm, fontWeight: '700' },
  about: { fontSize: fontSize.md, lineHeight: 23 },
  readMore: { alignSelf: 'flex-start', marginTop: -space.sm },
  map: { width: '100%', height: 170, borderRadius: radius.lg },
  comment: { flexDirection: 'row', gap: space.sm },
  commentText: { flex: 1, gap: 2 },
  commentBody: { fontSize: fontSize.md, lineHeight: 21 },
  addComment: { borderRadius: radius.pill, paddingHorizontal: space.md, minHeight: 42, justifyContent: 'center' },
  host: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  hostClub: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 0 },
  hostName: { fontSize: fontSize.md + 1, fontWeight: '700', flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shrink: { flex: 1, minWidth: 0, gap: 2 },
  small: { fontSize: fontSize.sm },
  dateCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  dateHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dateTile: { width: 50, borderRadius: radius.md, alignItems: 'center', paddingVertical: 6 },
  dateTop: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  dateDay: { fontSize: 22, fontWeight: '800', lineHeight: 26 },
  dateBottom: { fontSize: 11, fontWeight: '600' },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  footerNote: { textAlign: 'center', paddingVertical: space.sm },
  footerStack: { gap: space.sm },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  footerText: { flex: 1, minWidth: 0 },
  footerPrice: { fontSize: fontSize.lg + 1, fontWeight: '800' },
  footerButton: { minWidth: 150 },
  pad: { padding: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
