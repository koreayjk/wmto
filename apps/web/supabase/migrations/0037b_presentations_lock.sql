set search_path = wmto;
revoke insert, update, delete on presentations from anon, authenticated;
revoke all on featured_speakers from anon, authenticated;
revoke all on function in_my_tent(uuid) from public, anon;
revoke all on function register_presentation(text, text, text, text, text, text, int) from public, anon;
revoke all on function delete_presentation(uuid) from public, anon;
revoke all on function presentation_access(uuid) from public, anon;
revoke all on function tent_presentations(uuid) from public, anon;
revoke all on function featured_schedule(uuid) from public, anon;
revoke all on function set_featured(uuid, date, uuid, text) from public, anon;
revoke all on function clear_featured(uuid) from public, anon;
revoke all on function auto_featured(uuid, int) from public, anon;
grant execute on function in_my_tent(uuid), register_presentation(text, text, text, text, text, text, int), delete_presentation(uuid), presentation_access(uuid),
  tent_presentations(uuid), featured_schedule(uuid), set_featured(uuid, date, uuid, text), clear_featured(uuid), auto_featured(uuid, int) to authenticated;
