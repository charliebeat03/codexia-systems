alter table public.leads
  add column if not exists rejection_email_message_uuid text,
  add column if not exists rejection_email_message_id text,
  add column if not exists rejection_email_delivery_status text,
  add column if not exists rejection_email_event_at timestamptz,
  add column if not exists rejection_email_delivery_detail text;

alter table public.leads
  drop constraint if exists leads_rejection_email_delivery_status_check;

alter table public.leads
  add constraint leads_rejection_email_delivery_status_check
  check (
    rejection_email_delivery_status is null or
    rejection_email_delivery_status in (
      'accepted_by_mailjet',
      'sent_to_recipient_server',
      'delivered',
      'bounced',
      'blocked',
      'spam',
      'deferred',
      'unknown'
    )
  );

create index if not exists leads_rejection_email_message_uuid_idx
  on public.leads (rejection_email_message_uuid)
  where rejection_email_message_uuid is not null;

create index if not exists leads_rejection_email_message_id_idx
  on public.leads (rejection_email_message_id)
  where rejection_email_message_id is not null;
