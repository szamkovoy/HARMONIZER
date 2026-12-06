-- The text under the lesson 31 video was stored flush against the player.
-- Other lessons keep one blank line there. This adds only that line.
update public.course_lessons
set blocks = jsonb_set(blocks, '{2,markdown}', to_jsonb(E'\n\n' || (blocks->2->>'markdown')))
where id = 'soul-path-31'
  and jsonb_array_length(blocks) = 3
  and blocks->1->>'type' = 'video'
  and blocks->2->>'type' = 'text'
  and left(blocks->2->>'markdown', 2) is distinct from E'\n\n';
