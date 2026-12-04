alter table public.project_deliverables
  add column if not exists github_signals jsonb not null default '[]'::jsonb,
  add column if not exists github_signal_checked_at timestamptz;

alter table public.project_deliverables
  add constraint project_deliverables_github_signals_array_check
  check (jsonb_typeof(github_signals) = 'array')
  not valid;

alter table public.project_deliverables
  validate constraint project_deliverables_github_signals_array_check;

comment on column public.project_deliverables.github_signals is 'Last read-only GitHub state snapshot for linked issue, pull request, milestone and release references. Does not alter delivery status.';
