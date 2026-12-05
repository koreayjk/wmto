-- 텐트별 줌 호스트(줌 계정에 등록된 사용자 이메일). 비우면 연동 계정 소유자가 호스트
alter table wmto.chapters add column if not exists zoom_host_email text;
