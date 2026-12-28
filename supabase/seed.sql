-- Idempotent SQL seed for non-auth lab data (used after users/profiles exist,
-- or invoked via scripts/seed.ts which creates auth.users via Supabase Admin API first).
-- Contains ONLY made-up demo data (never real lab data).

with owner as (
  select id from profiles where role = 'admin' limit 1
),
proj as (
  insert into projects (name, description, created_by)
  select 'Demo Fermentation Study', 'Made-up screening project for Phase 1', owner.id
  from owner
  on conflict (name) do update set description = excluded.description
  returning id
),
exp as (
  insert into experiments (project_id, code, name, owner_id, human_summary)
  select proj.id, 'E001', 'Demo Shake Flask Batch 1', owner.id, 'Baseline made-up shake flask run.'
  from proj, owner
  on conflict (code) do update set name = excluded.name
  returning id
)
insert into samples (experiment_id, label, vessel, sampled_at, extra)
select exp.id, v.label, v.vessel, v.sampled_at::timestamptz, v.extra::jsonb
from exp,
(values
  ('4.1', 'Flask-A', '2026-12-01T04:30:00Z', '{"note": "early point"}'),
  ('4.10', 'Flask-A', '2026-12-01T10:30:00Z', '{"note": "later point; distinct from 4.1"}'),
  ('T_unknown', 'Flask-B', null, '{"note": "sampled_at intentionally null"}')
) as v(label, vessel, sampled_at, extra)
on conflict (experiment_id, label) do nothing;

insert into measurements (name, unit, aliases, due_hours)
values
  ('OD600', 'AU', array['OD', 'Optical Density'], 24),
  ('Glucose', 'g/L', array['Glc', 'D-Glucose'], 48),
  ('pH', 'pH', array['acidity'], 24)
on conflict (name) do nothing;
