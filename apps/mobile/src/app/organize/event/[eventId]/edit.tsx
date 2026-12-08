import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { CATEGORIES } from '@nikl/utils';
import { parseTags } from '@nikl/validation';
import { ComposerFrame, Section, type DiscardCopy } from '@/components/composer';
import { AudienceFields, tagsProblem } from '@/components/event-form/audience-fields';
import { ChoiceChips, Field, FieldError, Input, SwitchRow } from '@/components/event-form/form-bits';
import { PosterField } from '@/components/event-form/poster-field';
import { Button, EmptyState, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { manageEventHref } from '@/lib/event-form';
import { showFlash } from '@/lib/flash';
import { fetchEvent, OrganizerError, updateEvent, type EventEdit } from '@/lib/organizer';
import { supabase } from '@/lib/supabase';
import { space, useNiklTheme } from '@/theme';

const TITLE = 'Edit event';
const DISCARD: DiscardCopy = { title: 'Discard your changes?', body: 'The event stays as it was.', confirm: 'Discard' };
const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';
const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c.id as string, label: `${c.emoji} ${c.short}`, a11y: c.name }));

/** Edit an event's main details: poster, name, category, description, age limit, tags and women-only. Each date's time and tickets are edited from the date. */
export default function EditEventScreen() {
  const t = useNiklTheme();
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const id = typeof eventId === 'string' ? eventId : '';
  const { loading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; event: EventEdit | null; failed: boolean } | null>(null);
  const key = `${id}#${userId ?? ''}#${attempt}`;

  // Load once (not on every focus), so coming back from the photo picker keeps what you typed.
  useEffect(() => {
    if (!userId || !id || !supabase) return;
    let active = true;
    fetchEvent(id).then(
      (e) => {
        if (!active) return;
        const event = e
          ? { title: e.title, category: e.category, description: e.description, posterUrl: e.poster_url, womenOnly: e.women_only, ageLimit: e.age_limit, tags: e.tags ?? [] }
          : null;
        setLoaded({ key, event, failed: false });
      },
      () => {
        if (active) setLoaded({ key, event: null, failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [id, userId, key]);

  const current = loaded?.key === key ? loaded : null;
  let body;
  if (!supabase) {
    body = <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />;
  } else if (!loading && !userId) {
    body = (
      <EmptyState
        emoji="👋"
        title="Log in first"
        body="Use your phone number. We'll text you a 6-digit code, no password needed."
        action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
      />
    );
  } else if (loading || !current) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading the event" style={{ marginTop: space.xxl }} />;
  } else if (current.failed) {
    body = (
      <EmptyState
        emoji="📡"
        title="Couldn’t load this event"
        body="Check your internet connection and try again."
        action={{ label: 'Try again', onPress: () => setAttempt((a) => a + 1) }}
      />
    );
  } else if (!current.event || !userId) {
    body = <EmptyState emoji="🔍" title="Event not found" body="It may have been deleted, or it belongs to a club you don’t organize." />;
  } else {
    return <EditForm eventId={id} userId={userId} initial={current.event} />;
  }
  return (
    <ComposerFrame title={TITLE} dirty={false} busy={false} footer={null}>
      {body}
    </ComposerFrame>
  );
}

function EditForm({ eventId, userId, initial }: { eventId: string; userId: string; initial: EventEdit }) {
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState<string | null>(initial.category);
  const [description, setDescription] = useState(initial.description ?? '');
  const [posterUrl, setPosterUrl] = useState(initial.posterUrl);
  const [womenOnly, setWomenOnly] = useState(initial.womenOnly);
  const [ageLimit, setAgeLimit] = useState(initial.ageLimit);
  const [tagsText, setTagsText] = useState(initial.tags.join(', '));
  const [posterBusy, setPosterBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; category?: string; tags?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);

  const dirty =
    title !== initial.title ||
    category !== initial.category ||
    description !== (initial.description ?? '') ||
    posterUrl !== initial.posterUrl ||
    womenOnly !== initial.womenOnly ||
    ageLimit !== initial.ageLimit ||
    parseTags(tagsText).join(',') !== initial.tags.join(',');

  async function save() {
    if (busy || posterBusy) return;
    // The website's rules for this form.
    const found: typeof errors = {};
    if (title.trim().length < 3) found.title = 'Give the event a name (at least 3 characters).';
    if (!category) found.category = 'Pick a category.';
    const tagError = tagsProblem(tagsText);
    if (tagError) found.tags = tagError;
    setErrors(found);
    if (found.title || found.category || found.tags || !category) {
      setProblem(found.title ?? found.category ?? found.tags ?? null);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await updateEvent(eventId, { title, category, description: description.trim() || null, posterUrl, womenOnly, ageLimit, tags: parseTags(tagsText) });
    } catch (e) {
      setBusy(false);
      setProblem(e instanceof OrganizerError ? e.message : OFFLINE);
      return;
    }
    showFlash('Saved.');
    goBack(manageEventHref(eventId));
  }

  const footer = (
    <>
      <FieldError text={problem} />
      <Button label="Save changes" onPress={save} busy={busy} disabled={!dirty || posterBusy} />
    </>
  );

  return (
    <ComposerFrame title={TITLE} dirty={dirty} busy={busy} footer={footer} discard={DISCARD}>
      <Section title="Poster">
        <PosterField userId={userId} value={posterUrl} category={category} onChange={setPosterUrl} onBusy={setPosterBusy} />
      </Section>
      <Section title="Details">
        <Field label="Event name" error={errors.title}>
          <Input
            value={title}
            onChangeText={(v) => {
              setTitle(v);
              setErrors((e) => ({ ...e, title: undefined }));
            }}
            maxLength={120}
            invalid={Boolean(errors.title)}
            accessibilityLabel="Event name"
          />
        </Field>
        <Field label="Category" error={errors.category}>
          <ChoiceChips
            label="Category"
            options={CATEGORY_OPTIONS}
            value={category}
            onChange={(v) => {
              setCategory(v);
              setErrors((e) => ({ ...e, category: undefined }));
            }}
          />
        </Field>
        <Field label="Description" optional>
          <Input
            value={description}
            onChangeText={setDescription}
            placeholder="What happens, who it’s for, what to bring."
            multiline
            maxLength={5000}
            accessibilityLabel="Description, optional"
          />
        </Field>
      </Section>
      <Section title="Who it’s for">
        <AudienceFields
          ageLimit={ageLimit}
          onAgeLimit={setAgeLimit}
          tagsText={tagsText}
          onTagsText={(v) => {
            setTagsText(v);
            setErrors((e) => ({ ...e, tags: undefined }));
          }}
          tagsError={errors.tags}
        />
        <SwitchRow
          label="Women only"
          sub="Only women can book. They confirm it when booking, and you may check at the entry."
          value={womenOnly}
          onChange={setWomenOnly}
        />
      </Section>
    </ComposerFrame>
  );
}
