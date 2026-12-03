-- RoadKavachIndia v3: Support ESV (Emergency Services Vehicle) signup fields & phone shake SOS detection source

alter table public.user_profiles
  add column if not exists service_type text default '';

alter table public.accident_events drop constraint if exists accident_events_detection_source_check;
alter table public.accident_events
  add constraint accident_events_detection_source_check
  check (detection_source in ('accelerometer', 'speed_drop', 'manual_sos', 'simulation', 'shake_sos'));
