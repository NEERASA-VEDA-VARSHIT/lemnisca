-- Phase 5: Mark AI experiment overviews (summaries) stale automatically
-- when relevant source data changes. Preserves migrations 001–004 unchanged.

create or replace function public.mark_summaries_stale_by_experiment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_experiment_id uuid;
begin
  if tg_table_name = 'experiments' then
    v_experiment_id := coalesce(new.id, old.id);
  elsif tg_table_name in ('samples', 'expectations', 'uploads', 'comments') then
    v_experiment_id := coalesce(new.experiment_id, old.experiment_id);
  elsif tg_table_name = 'results' then
    select s.experiment_id into v_experiment_id
    from public.samples s
    where s.id = coalesce(new.sample_id, old.sample_id);
  elsif tg_table_name = 'suggestions' then
    select u.experiment_id into v_experiment_id
    from public.uploads u
    where u.id = coalesce(new.upload_id, old.upload_id);
  end if;

  if v_experiment_id is not null then
    update public.summaries
    set stale = true
    where experiment_id = v_experiment_id
      and stale = false;
  end if;

  return coalesce(new, old);
end;
$$;

create or replace function public.mark_summaries_stale_on_measurement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.summaries s
  set stale = true
  where s.stale = false
    and (
      exists (
        select 1 from public.expectations e
        where e.experiment_id = s.experiment_id
          and e.measurement_id = coalesce(new.id, old.id)
      )
      or exists (
        select 1
        from public.results r
        join public.samples sp on sp.id = r.sample_id
        where sp.experiment_id = s.experiment_id
          and r.measurement_id = coalesce(new.id, old.id)
      )
    );
  return coalesce(new, old);
end;
$$;

-- experiments: only when relevant descriptive/owner fields change
drop trigger if exists stale_summaries_experiments on public.experiments;
create trigger stale_summaries_experiments
  after update of name, human_summary, owner_id on public.experiments
  for each row
  when (
    new.name is distinct from old.name
    or new.human_summary is distinct from old.human_summary
    or new.owner_id is distinct from old.owner_id
  )
  execute procedure public.mark_summaries_stale_by_experiment();

-- samples
drop trigger if exists stale_summaries_samples_ins_del on public.samples;
create trigger stale_summaries_samples_ins_del
  after insert or delete on public.samples
  for each row execute procedure public.mark_summaries_stale_by_experiment();

drop trigger if exists stale_summaries_samples_upd on public.samples;
create trigger stale_summaries_samples_upd
  after update of label, vessel, sampled_at, extra on public.samples
  for each row
  when (
    new.label is distinct from old.label
    or new.vessel is distinct from old.vessel
    or new.sampled_at is distinct from old.sampled_at
    or new.extra is distinct from old.extra
  )
  execute procedure public.mark_summaries_stale_by_experiment();

-- results
drop trigger if exists stale_summaries_results_ins_del on public.results;
create trigger stale_summaries_results_ins_del
  after insert or delete on public.results
  for each row execute procedure public.mark_summaries_stale_by_experiment();

drop trigger if exists stale_summaries_results_upd on public.results;
create trigger stale_summaries_results_upd
  after update of raw_value, dilution, value, value_text, unit, upload_id, is_primary, flagged, extra on public.results
  for each row
  when (
    new.raw_value is distinct from old.raw_value
    or new.dilution is distinct from old.dilution
    or new.value is distinct from old.value
    or new.value_text is distinct from old.value_text
    or new.unit is distinct from old.unit
    or new.upload_id is distinct from old.upload_id
    or new.is_primary is distinct from old.is_primary
    or new.flagged is distinct from old.flagged
    or new.extra is distinct from old.extra
  )
  execute procedure public.mark_summaries_stale_by_experiment();

-- expectations
drop trigger if exists stale_summaries_expectations_ins_del on public.expectations;
create trigger stale_summaries_expectations_ins_del
  after insert or delete on public.expectations
  for each row execute procedure public.mark_summaries_stale_by_experiment();

drop trigger if exists stale_summaries_expectations_upd on public.expectations;
create trigger stale_summaries_expectations_upd
  after update of sample_id, measurement_id, needed, contact_id on public.expectations
  for each row
  when (
    new.sample_id is distinct from old.sample_id
    or new.measurement_id is distinct from old.measurement_id
    or new.needed is distinct from old.needed
    or new.contact_id is distinct from old.contact_id
  )
  execute procedure public.mark_summaries_stale_by_experiment();

-- uploads (state/error transitions matter; ignore pure 'uploading' initiation or no-op updates)
drop trigger if exists stale_summaries_uploads_del on public.uploads;
create trigger stale_summaries_uploads_del
  after delete on public.uploads
  for each row execute procedure public.mark_summaries_stale_by_experiment();

drop trigger if exists stale_summaries_uploads_upd on public.uploads;
create trigger stale_summaries_uploads_upd
  after update of state, error, sha256 on public.uploads
  for each row
  when (
    new.state is distinct from old.state
    or new.error is distinct from old.error
    or new.sha256 is distinct from old.sha256
  )
  execute procedure public.mark_summaries_stale_by_experiment();

-- suggestions (included in overview context)
drop trigger if exists stale_summaries_suggestions_ins_del on public.suggestions;
create trigger stale_summaries_suggestions_ins_del
  after insert or delete on public.suggestions
  for each row execute procedure public.mark_summaries_stale_by_experiment();

drop trigger if exists stale_summaries_suggestions_upd on public.suggestions;
create trigger stale_summaries_suggestions_upd
  after update of payload, model on public.suggestions
  for each row
  when (
    new.payload is distinct from old.payload
    or new.model is distinct from old.model
  )
  execute procedure public.mark_summaries_stale_by_experiment();

-- comments (included in overview context)
drop trigger if exists stale_summaries_comments_ins_del on public.comments;
create trigger stale_summaries_comments_ins_del
  after insert or delete on public.comments
  for each row execute procedure public.mark_summaries_stale_by_experiment();

drop trigger if exists stale_summaries_comments_upd on public.comments;
create trigger stale_summaries_comments_upd
  after update of body, result_id on public.comments
  for each row
  when (
    new.body is distinct from old.body
    or new.result_id is distinct from old.result_id
  )
  execute procedure public.mark_summaries_stale_by_experiment();

-- measurements (when unit, due_hours, contact_id, or name changes for used measurements)
drop trigger if exists stale_summaries_measurements_upd on public.measurements;
create trigger stale_summaries_measurements_upd
  after update of name, unit, contact_id, due_hours on public.measurements
  for each row
  when (
    new.name is distinct from old.name
    or new.unit is distinct from old.unit
    or new.contact_id is distinct from old.contact_id
    or new.due_hours is distinct from old.due_hours
  )
  execute procedure public.mark_summaries_stale_on_measurement();
