-- Zoom 연동: 일정에 만든 줌 회의 번호와 마지막 출석 가져오기 시각
alter table wmto.events
  add column if not exists zoom_meeting_id text,
  add column if not exists zoom_synced_at timestamptz;
