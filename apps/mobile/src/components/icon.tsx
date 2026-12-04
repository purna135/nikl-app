import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useNiklTheme } from '@/theme';

/**
 * Nikl's icons (DECISIONS.md D10): one simple, thin outline set (Ionicons) everywhere, filled only
 * to show "on" (a liked heart, the current tab). Use these instead of emoji or text glyphs for
 * controls; emoji stay for content (categories, badges).
 *
 * Icons are decoration for screen readers: the button around them carries the label.
 */
export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({
  name,
  size = 24,
  color,
}: {
  name: IconName;
  size?: number;
  /** Defaults to the main text colour. */
  color?: string;
}) {
  const t = useNiklTheme();
  return <Ionicons name={name} size={size} color={color ?? t.ink} accessible={false} importantForAccessibility="no" />;
}

/** The icons used across the app, by meaning, so screens stay consistent. */
export const ICONS = {
  back: 'chevron-back',
  close: 'close',
  more: 'ellipsis-horizontal',
  settings: 'settings-outline',
  menu: 'menu-outline',
  add: 'add',
  addBox: 'add-circle-outline',
  activity: 'heart-outline',
  like: 'heart-outline',
  liked: 'heart',
  comment: 'chatbubble-outline',
  share: 'paper-plane-outline',
  save: 'bookmark-outline',
  saved: 'bookmark',
  search: 'search-outline',
  refresh: 'refresh-outline',
  map: 'map-outline',
  list: 'list-outline',
  grid: 'grid-outline',
  calendar: 'calendar-outline',
  time: 'time-outline',
  place: 'location-outline',
  ticket: 'ticket-outline',
  scan: 'qr-code-outline',
  camera: 'camera-outline',
  image: 'image-outline',
  video: 'videocam-outline',
  play: 'play',
  muted: 'volume-mute-outline',
  sound: 'volume-high-outline',
  people: 'people-outline',
  person: 'person-outline',
  passport: 'ribbon-outline',
  money: 'wallet-outline',
  edit: 'create-outline',
  trash: 'trash-outline',
  check: 'checkmark',
  chevron: 'chevron-forward',
  down: 'chevron-down',
  bell: 'notifications-outline',
  lock: 'lock-closed-outline',
  info: 'information-circle-outline',
  logout: 'log-out-outline',
  flag: 'flag-outline',
  block: 'ban-outline',
  send: 'arrow-up-circle',
} as const satisfies Record<string, IconName>;
