import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { categoryById } from '@nikl/utils';
import { supabase } from './supabase';

export type MyProfile = { name: string | null; username: string | null; area: string | null; interests: string[] };

/** Loads the signed-in person's public profile. */
export async function fetchMyProfile(userId: string): Promise<MyProfile | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('profiles').select('name, username, area, interests').eq('id', userId).maybeSingle();
  return data ?? null;
}

/** A profile counts as set up once it has a username (set by complete_profile). */
export const isProfileComplete = (p: MyProfile | null) => Boolean(p?.username);

/** The profile, refreshed every time the screen comes into focus (e.g. after set-up). */
export function useMyProfile(userId: string | undefined) {
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!userId) {
        setProfile(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      fetchMyProfile(userId).then((p) => {
        if (!active) return;
        setProfile(p);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [userId]),
  );

  return { profile, loading };
}

/** What "Edit profile" changes. `avatarPath` is a post-media path (or an older full link). */
export type EditableProfile = {
  name: string;
  username: string;
  bio: string;
  area: string | null;
  interests: string[];
  avatarPath: string | null;
};

/** The signed-in person's profile as it is now, for the edit form. Null: not set up. Throws on failure. */
export async function fetchEditableProfile(userId: string): Promise<EditableProfile | null> {
  if (!supabase) return null;
  const [{ data, error }, { data: own }] = await Promise.all([
    supabase.from('profiles').select('name, username, bio, area, interests, avatar_url').eq('id', userId).maybeSingle(),
    // A photo or bio held back before P48 (or while the admin review switch is on): shown here so it doesn't look lost.
    supabase.from('profiles_private').select('profile_pending').eq('id', userId).maybeSingle(),
  ]);
  if (error) throw error;
  if (!data?.username) return null;
  const pending = own?.profile_pending && typeof own.profile_pending === 'object' && !Array.isArray(own.profile_pending) ? own.profile_pending : {};
  const pendingBio = typeof pending.bio === 'string' ? pending.bio : null;
  const pendingAvatar = typeof pending.avatar === 'string' ? pending.avatar : null;
  return {
    name: data.name ?? '',
    username: data.username,
    bio: pendingBio ?? data.bio ?? '',
    area: data.area,
    // Only interests that are still on the list (the form can't show, or remove, any others).
    interests: (data.interests ?? []).filter((id) => categoryById(id) !== undefined),
    avatarPath: pendingAvatar ?? data.avatar_url,
  };
}

const SAVE_FAILED = 'Couldn’t save. Check your internet connection and try again.';

/** update_profile and set_profile_photo explain what's wrong in plain words (codes 22023, 23505, 42501). */
function profileMessage(error: { code?: string; message?: string }): string {
  return error.code && ['22023', '23505', '42501', 'P0001'].includes(error.code) && error.message ? error.message : SAVE_FAILED;
}

/**
 * Saves name, username, bio, area and interests. They go live straight away (DECISIONS.md P48).
 * Returns a message to show when it didn't work, else null.
 */
export async function saveProfile(p: { name: string; username: string; bio: string; area: string; interests: string[] }): Promise<string | null> {
  if (!supabase) return SAVE_FAILED;
  try {
    const { error } = await supabase.rpc('update_profile', {
      p_name: p.name,
      p_username: p.username,
      p_bio: p.bio,
      p_area: p.area,
      p_interests: p.interests,
    });
    return error ? profileMessage(error) : null;
  } catch {
    return SAVE_FAILED;
  }
}

/**
 * Sets the profile photo to a photo you uploaded (the path uploadPhoto returns), or removes it
 * (null). Returns a message to show when it didn't work, else null.
 */
export async function setProfilePhoto(path: string | null): Promise<string | null> {
  if (!supabase) return SAVE_FAILED;
  try {
    // The database takes null to remove the photo; the generated types only say text.
    const { error } = await supabase.rpc('set_profile_photo', { p_path: path as string });
    return error ? profileMessage(error) : null;
  } catch {
    return SAVE_FAILED;
  }
}

/** One of your Moments (short videos), for the Moments tab on your profile. */
export type MyMoment = {
  moment_id: string;
  author_type: string;
  status: string;
  caption: string | null;
  thumbnail_url: string | null;
  created_at: string;
  moderation_status: string;
};

/** Someone's ready Moments, for their profile (newest first, up to 60). Throws on failure. */
export async function fetchPersonMoments(username: string): Promise<MyMoment[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('person_moments', { p_username: username });
  if (error) throw error;
  return (data ?? []) as MyMoment[];
}

/** The Moments you made (yourself, newest first, up to 100). Throws on failure (for useFocusData). */
export async function fetchMyMoments(): Promise<MyMoment[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_moments');
  if (error) throw error;
  return ((data ?? []) as MyMoment[]).filter((m) => m.author_type === 'user');
}
