\set ON_ERROR_STOP on

do $$
begin
  if to_regclass('public.crm_quote_versions') is null
     or to_regclass('public.crm_quote_access_tokens') is null
     or to_regclass('public.crm_quote_decisions') is null
     or to_regclass('public.crm_quote_payments') is null then
    raise exception 'Digital quote tables were not created';
  end if;

  if not (select relrowsecurity from pg_class where oid='public.crm_quote_access_tokens'::regclass) then
    raise exception 'Quote access tokens must have RLS enabled';
  end if;

  if has_function_privilege('anon','public.crm_accept_public_quote(text,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.crm_accept_public_quote(text,text,text)','EXECUTE') then
    raise exception 'Public quote acceptance RPC must not be executable by anon/authenticated';
  end if;
  if not has_function_privilege('service_role','public.crm_accept_public_quote(text,text,text)','EXECUTE') then
    raise exception 'service_role must be able to execute quote acceptance RPC';
  end if;
  if has_function_privilege('anon','private.is_staff()','EXECUTE')
     or not has_function_privilege('authenticated','private.is_staff()','EXECUTE') then
    raise exception 'Private staff helper grants are incorrect';
  end if;
end
$$;

insert into auth.users(id) values
 ('00000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into public.profiles(id,email,display_name,role) values
 ('00000000-0000-0000-0000-000000000001','owner@example.test','Test Owner','owner'),
 ('00000000-0000-0000-0000-000000000002','client@example.test','Test Client','client')
on conflict (id) do nothing;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claims','{"app_metadata":{"role":"owner"}}',false);

do $$
begin
  if not private.is_active_account() or not private.is_owner() or not private.is_staff() then
    raise exception 'Active owner must pass private role helpers';
  end if;
  update public.profiles set is_active=false where id='00000000-0000-0000-0000-000000000001';
  if private.is_active_account() or private.is_owner() or private.is_staff() then
    raise exception 'Inactive account must fail private role helpers';
  end if;
  update public.profiles set is_active=true where id='00000000-0000-0000-0000-000000000001';
end
$$;

insert into public.crm_contacts(id,contact_type,display_name,organization_name,email)
values ('00000000-0000-0000-0000-000000000101','person','Test Client',null,'client@example.test');

insert into public.leads(id,name,email,service,details,status,source,contact_id)
values ('00000000-0000-0000-0000-000000000201','Test Client','client@example.test','Website','Migration integration test','new','website','00000000-0000-0000-0000-000000000101');

insert into public.crm_opportunities(id,contact_id,lead_id,title,stage,probability,created_by)
values ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000201','Test opportunity','new',10,'00000000-0000-0000-0000-000000000001');

insert into public.crm_quotes(id,quote_number,contact_id,opportunity_id,status,currency,subtotal,discount,total,valid_until,created_by)
values ('00000000-0000-0000-0000-000000000401',900001,'00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000301','sent','USD',100,0,100,current_date+30,'00000000-0000-0000-0000-000000000001');

insert into public.crm_quote_versions(id,quote_id,version_number,snapshot,created_by)
values ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000401',1,'{"scope":"Test scope"}','00000000-0000-0000-0000-000000000001');

insert into public.crm_quote_access_tokens(id,quote_id,version_id,token_hash,expires_at)
values ('00000000-0000-0000-0000-000000000601','00000000-0000-0000-0000-000000000401','00000000-0000-0000-0000-000000000501',repeat('a',64),now()+interval '1 day');

set request.jwt.claim.role = 'service_role';

do $$
declare
  v_project_id uuid;
begin
  perform public.crm_accept_public_quote(repeat('a',64),'Test Client','client@example.test');

  if (select status from public.crm_quotes where id='00000000-0000-0000-0000-000000000401') <> 'accepted' then
    raise exception 'Quote acceptance did not update quote status';
  end if;
  if (select payment_status from public.crm_quotes where id='00000000-0000-0000-0000-000000000401') <> 'unpaid' then
    raise exception 'Quote acceptance must not imply payment';
  end if;

  select id into v_project_id from public.projects where quote_id='00000000-0000-0000-0000-000000000401';
  if v_project_id is null then raise exception 'Accepted quote did not create a project'; end if;
  if (select client_id from public.projects where id=v_project_id) <> '00000000-0000-0000-0000-000000000002' then
    raise exception 'Accepted project was not assigned to the matching client profile';
  end if;

  if to_regclass('public.work_cases') is not null then
    if not exists (
      select 1 from public.work_cases
      where lead_id='00000000-0000-0000-0000-000000000201'
        and project_id=v_project_id
        and client_id='00000000-0000-0000-0000-000000000002'
        and status='active'
    ) then
      raise exception 'Accepted opportunity did not link project/client to its work case';
    end if;
  end if;
end
$$;

select public.crm_record_quote_payment(
  '00000000-0000-0000-0000-000000000401',40,'bank_transfer','test-ref','partial payment',
  '00000000-0000-0000-0000-000000000001'
);

set request.jwt.claim.role = 'authenticated';

do $$
declare
  blocked boolean := false;
begin
  begin
    update public.crm_quotes set payment_status='paid'
    where id='00000000-0000-0000-0000-000000000401';
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then raise exception 'Authenticated role bypassed the payment guard'; end if;
end
$$;

set request.jwt.claim.role = 'service_role';

select public.crm_record_quote_payment(
  '00000000-0000-0000-0000-000000000401',60,'bank_transfer','test-ref-2','final payment',
  '00000000-0000-0000-0000-000000000001'
);

insert into public.crm_quotes(id,quote_number,contact_id,status,currency,subtotal,discount,total,valid_until,created_by)
values ('00000000-0000-0000-0000-000000000402',900002,'00000000-0000-0000-0000-000000000101','sent','USD',25,0,25,current_date+30,'00000000-0000-0000-0000-000000000001');

insert into public.crm_quote_versions(id,quote_id,version_number,snapshot,created_by)
values ('00000000-0000-0000-0000-000000000502','00000000-0000-0000-0000-000000000402',1,'{"scope":"Rejected test"}','00000000-0000-0000-0000-000000000001');

insert into public.crm_quote_access_tokens(id,quote_id,version_id,token_hash,expires_at)
values ('00000000-0000-0000-0000-000000000602','00000000-0000-0000-0000-000000000402','00000000-0000-0000-0000-000000000502',repeat('b',64),now()+interval '1 day');

select public.crm_reject_public_quote(repeat('b',64),'Test Client','client@example.test','Test rejection');

do $$
begin
  if (select status from public.crm_quotes where id='00000000-0000-0000-0000-000000000401') <> 'accepted'
     or (select payment_status from public.crm_quotes where id='00000000-0000-0000-0000-000000000401') <> 'paid' then
    raise exception 'Payment recording did not reach paid state';
  end if;
  if (select status from public.crm_quotes where id='00000000-0000-0000-0000-000000000402') <> 'rejected' then
    raise exception 'Quote rejection did not update quote status';
  end if;
end
$$;

do $$
declare
  case_id uuid;
  draft_submission_id uuid;
  submitted_submission_id uuid;
  answer_id uuid;
  blocked boolean;
begin
  if to_regclass('public.work_cases') is null then
    return;
  end if;

  if not (select relrowsecurity from pg_class where oid='public.work_cases'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.discovery_form_links'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.project_requirements'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.project_deliverables'::regclass) then
    raise exception 'Core delivery tables must have RLS enabled';
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='work_cases' and policyname='work_cases_client_read')
     or not exists (select 1 from pg_policies where schemaname='public' and tablename='project_requirements' and policyname='project_requirements_client_read')
     or not exists (select 1 from pg_policies where schemaname='public' and tablename='project_deliverables' and policyname='project_deliverables_client_read') then
    raise exception 'Client RLS policies for delivery data are missing';
  end if;

  if has_table_privilege('authenticated','public.discovery_form_links','SELECT')
     or has_table_privilege('authenticated','public.discovery_submissions','SELECT')
     or has_table_privilege('authenticated','public.discovery_answers','SELECT') then
    raise exception 'Private discovery response tables must not be directly readable by authenticated';
  end if;

  insert into public.crm_contacts(id,contact_type,display_name,email)
  values ('00000000-0000-0000-0000-000000000102','person','Second Client','second@example.test');

  insert into public.leads(id,name,email,service,details,status,source,contact_id)
  values ('00000000-0000-0000-0000-000000000202','Second Client','second@example.test','Website','Unique project guard test','new','website','00000000-0000-0000-0000-000000000102');

  insert into public.crm_opportunities(id,contact_id,lead_id,project_id,title,stage,probability,created_by)
  values ('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000202',
    (select id from public.projects where quote_id='00000000-0000-0000-0000-000000000401'),
    'Second opportunity','new',10,'00000000-0000-0000-0000-000000000001');

  if (select project_id from public.work_cases where lead_id='00000000-0000-0000-0000-000000000202') is not null then
    raise exception 'A project already assigned to another case was linked a second time';
  end if;

  select id into case_id from public.work_cases where lead_id='00000000-0000-0000-0000-000000000201';
  if case_id is null then raise exception 'Lead trigger did not create a work case'; end if;

  insert into public.discovery_forms(id,case_id,title,status,current_version,created_by)
  values ('00000000-0000-0000-0000-000000000701',case_id,'Test discovery','published',1,'00000000-0000-0000-0000-000000000001');

  insert into public.discovery_form_versions(id,form_id,version,schema,source_text,created_by)
  values ('00000000-0000-0000-0000-000000000702','00000000-0000-0000-0000-000000000701',1,'{"questions":[]}','Test source','00000000-0000-0000-0000-000000000001');

  insert into public.discovery_form_links(id,form_version_id,token_hash,recipient_email,expires_at,created_by)
  values
   ('00000000-0000-0000-0000-000000000703','00000000-0000-0000-0000-000000000702',repeat('c',64),'client@example.test',now()+interval '1 day','00000000-0000-0000-0000-000000000001'),
   ('00000000-0000-0000-0000-000000000704','00000000-0000-0000-0000-000000000702',repeat('d',64),'client@example.test',now()+interval '1 day','00000000-0000-0000-0000-000000000001');

  insert into public.discovery_submissions(id,form_link_id,case_id,status,respondent_name,respondent_email)
  values
   ('00000000-0000-0000-0000-000000000705','00000000-0000-0000-0000-000000000703',case_id,'draft','Test Client','client@example.test'),
   ('00000000-0000-0000-0000-000000000706','00000000-0000-0000-0000-000000000704',case_id,'draft','Test Client','client@example.test');

  submitted_submission_id := '00000000-0000-0000-0000-000000000705';
  draft_submission_id := '00000000-0000-0000-0000-000000000706';

  insert into public.discovery_answers(id,submission_id,question_id,answer)
  values ('00000000-0000-0000-0000-000000000707',submitted_submission_id,'q1','{"text":"answer"}');

  update public.discovery_submissions set status='submitted',submitted_at=now()
  where id=submitted_submission_id;

  blocked := false;
  begin
    update public.discovery_answers set submission_id=draft_submission_id
    where id='00000000-0000-0000-0000-000000000707';
  exception when others then
    blocked := position('Answers belonging to a submitted response are immutable' in sqlerrm) > 0;
  end;
  if not blocked then raise exception 'Answer could be moved out of a submitted response'; end if;

  blocked := false;
  begin
    delete from public.discovery_answers where id='00000000-0000-0000-0000-000000000707';
  exception when others then
    blocked := position('Answers belonging to a submitted response are immutable' in sqlerrm) > 0;
  end;
  if not blocked then raise exception 'Answer belonging to a submitted response could be deleted'; end if;

  blocked := false;
  begin
    update public.discovery_submissions set status='draft' where id=submitted_submission_id;
  exception when others then
    blocked := position('Submitted discovery responses are immutable' in sqlerrm) > 0;
  end;
  if not blocked then raise exception 'Submitted response could be edited'; end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='projects' and column_name='github_repo_url'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='project_deliverables' and column_name='github_signals'
  ) then
    raise exception 'GitHub delivery metadata columns are missing';
  end if;
end
$$;
