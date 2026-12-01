drop index if exists public.account_invitations_one_pending_email_idx;
create unique index account_invitations_one_pending_email_idx on public.account_invitations(lower(email)) where status in ('pending','processing');
