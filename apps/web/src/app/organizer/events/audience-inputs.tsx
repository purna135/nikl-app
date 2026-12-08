"use client";

import { useState } from "react";
import { AGE_LIMITS, MAX_TAGS, parseTags } from "@nikl/validation";
import { Field, describedBy } from "@/components/form-field";

/**
 * Who an event is for (D23): an age limit, up to 6 tags and women-only. Shared by the new and edit
 * event forms; the inputs keep their own state so a form error doesn't clear them.
 */
export function AudienceInputs({
  ageLimit = null,
  tags = [],
  womenOnly = false,
  errors = {},
}: {
  ageLimit?: number | null;
  tags?: string[];
  womenOnly?: boolean;
  errors?: Record<string, string>;
}) {
  const [age, setAge] = useState(ageLimit ? String(ageLimit) : "");
  const [tagText, setTagText] = useState(tags.join(", "));
  const [women, setWomen] = useState(womenOnly);
  const shown = parseTags(tagText);
  const tagError = errors.tags ?? Object.entries(errors).find(([k]) => k.startsWith("tags."))?.[1];
  return (
    <>
      <Field id="ageLimit" label="Age limit" hint="People confirm their age when they book. You may check ID at the entry.">
        <select id="ageLimit" name="ageLimit" className="input narrow" value={age} onChange={(e) => setAge(e.target.value)}>
          <option value="">All ages</option>
          {AGE_LIMITS.map((n) => (
            <option key={n} value={n}>{`${n}+`}</option>
          ))}
        </select>
      </Field>
      <Field id="tags" label="Tags" optional hint={`Up to ${MAX_TAGS}, separated by commas. They help people find it in Explore.`} error={tagError}>
        <input
          id="tags"
          name="tags"
          className="input"
          value={tagText}
          onChange={(e) => setTagText(e.target.value)}
          placeholder="rooftop, live music, beginners"
          maxLength={200}
          {...describedBy("tags", tagError)}
        />
      </Field>
      {shown.length > 0 && (
        <p className="tags" aria-hidden>
          {shown.map((t) => (
            <span key={t} className="tag">{`#${t}`}</span>
          ))}
        </p>
      )}
      <label className="check">
        <input type="checkbox" name="womenOnly" checked={women} onChange={(e) => setWomen(e.target.checked)} />
        Women only
      </label>
      <p className="hint">Only women can book. They confirm it when booking, and you may check at the entry.</p>
    </>
  );
}
