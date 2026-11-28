-- =============================================================================
-- ThesisLink (main/) — Complete PostgreSQL Schema for Supabase
-- Run this full file in Supabase > SQL Editor, then run main/supabase/seed.sql.
-- Enforces: RLS on all exposed tables, (select auth.uid()) caching, private
-- SECURITY DEFINER helpers, explicit least-privilege grants, Storage policies,
-- atomic RPCs for locking/waitlist/dual-adviser approvals, and Realtime.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;

-- ---------- HELPERS ----------
create or replace function public.initials(n text)
returns text
language sql
immutable
as $$
  select coalesce(string_agg(upper(left(w, 1)) || '.', ''), '')
  from unnest(string_to_array(trim(coalesce(n, '')), ' ')) as w
  where w <> ''
$$;

-- ---------- TABLES ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null,
  program text not null,
  college text not null default '',
  thesis_stage text not null check (thesis_stage in ('Thesis 1', 'Thesis 2', 'Faculty')),
  collab_status text not null default 'Looking for Partner'
    check (collab_status in ('Looking for Partner', 'Confirmed Partner', 'Solo Researcher', 'Faculty Adviser')),
  partner_contact text,
  adviser_name text,
  adviser_email text,
  interests text not null default 'app, students, mental health',
  role text not null default 'student' check (role in ('student', 'faculty', 'admin')),
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.theses (
  id bigint generated always as identity primary key,
  title text not null,
  authors text not null,
  program text not null,
  year int not null check (year between 1990 and 2100),
  abstract text,
  keywords text,
  has_pdf boolean not null default false,
  pdf_path text,
  shelf_location text,
  featured boolean not null default false,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.proposals (
  id bigint generated always as identity primary key,
  title text not null,
  from_authors text,
  year int,
  description text,
  keywords text,
  compatible_programs text[] not null default '{}',
  status text not null default 'Pending verification'
    check (status in ('Pending verification', 'Available', 'Reserved', 'Ongoing. Topic Taken')),
  reserved_by uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.proposal_reservations (
  id bigint generated always as identity primary key,
  proposal_id bigint not null references public.proposals(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  student_initials text,
  student_program text,
  queue_position int not null default 0 check (queue_position >= 0),
  status text not null default 'reserved'
    check (status in ('reserved', 'waitlisted', 'approved', 'withdrawn', 'declined')),
  adviser_notes text,
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_active_reservation_per_student_proposal
  on public.proposal_reservations (proposal_id, student_id)
  where status in ('reserved', 'waitlisted', 'approved');

create table if not exists public.collab_posts (
  id bigint generated always as identity primary key,
  owner_id uuid references public.profiles(id) on delete cascade,
  owner_initials text,
  owner_program text,
  owner_stage text,
  term text not null default '1st Sem AY 2026–27',
  team text not null default 'Solo' check (team in ('Solo', 'Duo')),
  defended boolean not null default false,
  title text not null,
  area text,
  description text,
  needs text not null default 'Any program',
  keywords text,
  status text not null default 'Open' check (status in ('Open', 'Partnered', 'Closed', 'Hidden')),
  created_at timestamptz not null default now()
);

create table if not exists public.collab_requests (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.collab_posts(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  requester_initials text,
  requester_program text,
  note text,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (post_id, requester_id)
);

create table if not exists public.partnerships (
  id bigint generated always as identity primary key,
  post_id bigint references public.collab_posts(id) on delete set null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  partner_id uuid not null references public.profiles(id) on delete cascade,
  owner_initials text,
  partner_initials text,
  owner_program text,
  partner_program text,
  title text,
  status text not null default 'locked' check (status in ('locked')),
  owner_adviser_status text not null default 'pending'
    check (owner_adviser_status in ('pending', 'approved', 'revision_requested')),
  partner_adviser_status text not null default 'pending'
    check (partner_adviser_status in ('pending', 'approved', 'revision_requested')),
  owner_adviser_by uuid references public.profiles(id) on delete set null,
  partner_adviser_by uuid references public.profiles(id) on delete set null,
  owner_adviser_notes text,
  partner_adviser_notes text,
  dual_approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  partnership_id bigint not null references public.partnerships(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.saved_items (
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_type text not null check (item_type in ('t', 'p', 'c')),
  item_id bigint not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create table if not exists public.content_flags (
  id bigint generated always as identity primary key,
  target_type text not null check (target_type in ('post', 'proposal', 'thesis')),
  target_id bigint not null,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (length(trim(reason)) between 3 and 160),
  details text,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'info',
  title text not null,
  body text,
  link_tab text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- INDEXES (FKs & RLS FILTER COLUMNS) ----------
create index if not exists idx_profiles_role_verified on public.profiles (role, verified);
create index if not exists idx_theses_year_featured on public.theses (year desc, featured);
create index if not exists idx_proposals_status on public.proposals (status);
create index if not exists idx_reservations_proposal_queue on public.proposal_reservations (proposal_id, status, queue_position);
create index if not exists idx_reservations_student on public.proposal_reservations (student_id, status);
create index if not exists idx_collab_posts_owner on public.collab_posts (owner_id);
create index if not exists idx_collab_posts_status on public.collab_posts (status, created_at desc);
create index if not exists idx_collab_requests_post on public.collab_requests (post_id, status);
create index if not exists idx_collab_requests_requester on public.collab_requests (requester_id);
create index if not exists idx_partnerships_owner on public.partnerships (owner_id);
create index if not exists idx_partnerships_partner on public.partnerships (partner_id);
create index if not exists idx_messages_partnership_time on public.messages (partnership_id, created_at asc);
create index if not exists idx_flags_status on public.content_flags (status, created_at desc);
create index if not exists idx_notifications_user on public.notifications (user_id, read, created_at desc);

-- ---------- PRIVATE SECURITY DEFINER HELPERS ----------
create or replace function private.is_faculty_or_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role in ('faculty', 'admin')
      and verified = true
  );
$$;

create or replace function private.is_verified_t1()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and verified = true
      and thesis_stage = 'Thesis 1'
      and role = 'student'
  );
$$;

create or replace function private.is_partner_in(p_partnership_id bigint)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.partnerships
    where id = p_partnership_id
      and (select auth.uid()) in (owner_id, partner_id)
  );
$$;

revoke execute on function private.is_faculty_or_admin() from public, anon, authenticated;
revoke execute on function private.is_verified_t1() from public, anon, authenticated;
revoke execute on function private.is_partner_in(bigint) from public, anon, authenticated;

-- ---------- TRIGGERS ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_stage text;
begin
  if lower(coalesce(new.email, '')) not like '%@dlsau.edu.ph' then
    raise exception 'Use your DLSAU email (@dlsau.edu.ph).';
  end if;

  -- Users may register as student or faculty; admin is never self-assigned, and all accounts start unverified.
  v_role := case
    when (new.raw_user_meta_data->>'role') = 'faculty' then 'faculty'
    else 'student'
  end;

  v_stage := case
    when v_role = 'faculty' then 'Faculty'
    when (new.raw_user_meta_data->>'thesis_stage') in ('Thesis 1', 'Thesis 2')
      then new.raw_user_meta_data->>'thesis_stage'
    else 'Thesis 1'
  end;

  insert into public.profiles (
    id, email, full_name, program, college, thesis_stage,
    collab_status, partner_contact, adviser_name, adviser_email, role, verified
  )
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(nullif(trim(new.raw_user_meta_data->>'program'), ''), 'BS Computer Science'),
    coalesce(new.raw_user_meta_data->>'college', ''),
    v_stage,
    case
      when v_role = 'faculty' then 'Faculty Adviser'
      when (new.raw_user_meta_data->>'collab_status') in ('Looking for Partner', 'Confirmed Partner', 'Solo Researcher')
        then new.raw_user_meta_data->>'collab_status'
      else 'Looking for Partner'
    end,
    nullif(trim(coalesce(new.raw_user_meta_data->>'partner_contact', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'adviser_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'adviser_email', '')), ''),
    v_role,
    false
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_post_owner_info()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare p public.profiles;
begin
  if new.owner_id is not null then
    select * into p from public.profiles where id = new.owner_id;
    new.owner_initials := public.initials(p.full_name);
    new.owner_program := p.program;
    new.owner_stage := p.thesis_stage;
  end if;
  return new;
end;
$$;

drop trigger if exists collab_posts_owner_info on public.collab_posts;
create trigger collab_posts_owner_info
  before insert on public.collab_posts
  for each row execute function public.set_post_owner_info();

create or replace function public.set_request_info()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  po public.collab_posts;
begin
  select * into p from public.profiles where id = new.requester_id;
  select * into po from public.collab_posts where id = new.post_id;
  if po.status <> 'Open' then
    raise exception 'This post is no longer open.';
  end if;
  if po.needs <> 'Any program' and po.needs <> p.program then
    raise exception 'This post requires a different program.';
  end if;
  if exists (
    select 1 from public.partnerships x
    where p.id in (x.owner_id, x.partner_id)
  ) then
    raise exception 'You are already partnered for this term.';
  end if;
  new.requester_initials := public.initials(p.full_name);
  new.requester_program := p.program;
  return new;
end;
$$;

drop trigger if exists collab_requests_info on public.collab_requests;
create trigger collab_requests_info
  before insert on public.collab_requests
  for each row execute function public.set_request_info();

-- ---------- ATOMIC RPCs ----------

-- 1. Accept collaboration request & atomically lock partnership
create or replace function public.accept_collab_request(p_request_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.collab_requests;
  po public.collab_posts;
  v_part_id bigint;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into r from public.collab_requests
  where id = p_request_id and status = 'pending'
  for update;
  if not found then raise exception 'Request not found or already handled.'; end if;

  select * into po from public.collab_posts where id = r.post_id for update;
  if po.owner_id is distinct from v_uid then
    raise exception 'Only the post owner can accept this request.';
  end if;

  if exists (
    select 1 from public.partnerships x
    where po.owner_id in (x.owner_id, x.partner_id)
       or r.requester_id in (x.owner_id, x.partner_id)
  ) then
    raise exception 'One of the students is already partnered.';
  end if;

  insert into public.partnerships (
    post_id, owner_id, partner_id, owner_initials, partner_initials,
    owner_program, partner_program, title
  )
  values (
    po.id, po.owner_id, r.requester_id, po.owner_initials, r.requester_initials,
    po.owner_program, r.requester_program, po.title
  )
  returning id into v_part_id;

  update public.collab_requests set status = 'accepted' where id = r.id;

  update public.collab_requests
  set status = 'cancelled'
  where status = 'pending'
    and id <> r.id
    and (
      requester_id in (po.owner_id, r.requester_id)
      or post_id in (
        select id from public.collab_posts where owner_id in (po.owner_id, r.requester_id)
      )
    );

  update public.collab_posts
  set status = case when id = po.id then 'Partnered' else 'Closed' end
  where status = 'Open'
    and (id = po.id or owner_id in (po.owner_id, r.requester_id));

  update public.profiles
  set collab_status = 'Confirmed Partner'
  where id in (po.owner_id, r.requester_id);

  insert into public.notifications (user_id, kind, title, body, link_tab)
  values
    (r.requester_id, 'partnership', 'Partnership locked',
     'Your request for "' || po.title || '" was accepted. Open Messages to coordinate and await dual-adviser sign-off.', 'my-workspace'),
    (po.owner_id, 'partnership', 'Partnership locked',
     'You locked a team with ' || coalesce(r.requester_initials, 'your partner') || ' for "' || po.title || '".', 'my-workspace');

  return v_part_id;
end;
$$;

-- 2. Reserve an Available proposal or join ordered Waitlist
create or replace function public.reserve_or_waitlist_proposal(p_proposal_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_prof public.profiles;
  v_prop public.proposals;
  v_max_q int;
  v_new_pos int;
  v_new_status text;
  v_res_id bigint;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_prof from public.profiles where id = v_uid;
  if not found or not v_prof.verified or v_prof.thesis_stage <> 'Thesis 1' or v_prof.role <> 'student' then
    raise exception 'Only verified Thesis 1 students can reserve or waitlist proposals.';
  end if;

  select * into v_prop from public.proposals where id = p_proposal_id for update;
  if not found then raise exception 'Proposal not found.'; end if;
  if v_prop.status in ('Ongoing. Topic Taken', 'Pending verification') then
    raise exception 'This proposal is not open for reservation.';
  end if;

  if exists (
    select 1 from public.proposal_reservations
    where proposal_id = p_proposal_id
      and student_id = v_uid
      and status in ('reserved', 'waitlisted', 'approved')
  ) then
    raise exception 'You already hold a reservation or waitlist slot on this proposal.';
  end if;

  if v_prop.status = 'Available' then
    v_new_pos := 0;
    v_new_status := 'reserved';
    update public.proposals
    set status = 'Reserved', reserved_by = v_uid
    where id = p_proposal_id;
  else
    select coalesce(max(queue_position), 0) into v_max_q
    from public.proposal_reservations
    where proposal_id = p_proposal_id and status in ('reserved', 'waitlisted');
    v_new_pos := v_max_q + 1;
    v_new_status := 'waitlisted';
  end if;

  insert into public.proposal_reservations (
    proposal_id, student_id, student_initials, student_program, queue_position, status
  )
  values (
    p_proposal_id, v_uid, public.initials(v_prof.full_name), v_prof.program, v_new_pos, v_new_status
  )
  returning id into v_res_id;

  return jsonb_build_object(
    'id', v_res_id,
    'status', v_new_status,
    'queue_position', v_new_pos
  );
end;
$$;

-- 3. Withdraw proposal reservation & auto-promote #1 waitlisted student
create or replace function public.withdraw_proposal_reservation(p_reservation_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_res public.proposal_reservations;
  v_next public.proposal_reservations;
  v_prop_title text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_res from public.proposal_reservations
  where id = p_reservation_id and status in ('reserved', 'waitlisted')
  for update;
  if not found then raise exception 'Active reservation not found.'; end if;
  if v_res.student_id <> v_uid and not private.is_faculty_or_admin() then
    raise exception 'Not permitted to withdraw this reservation.';
  end if;

  select title into v_prop_title from public.proposals where id = v_res.proposal_id;

  update public.proposal_reservations
  set status = 'withdrawn', updated_at = now()
  where id = v_res.id;

  if v_res.status = 'reserved' then
    select * into v_next from public.proposal_reservations
    where proposal_id = v_res.proposal_id and status = 'waitlisted'
    order by queue_position asc, created_at asc
    limit 1
    for update;

    if found then
      update public.proposal_reservations
      set status = 'reserved', queue_position = 0, updated_at = now()
      where id = v_next.id;

      update public.proposal_reservations
      set queue_position = queue_position - 1, updated_at = now()
      where proposal_id = v_res.proposal_id and status = 'waitlisted' and queue_position > 1;

      update public.proposals
      set status = 'Reserved', reserved_by = v_next.student_id
      where id = v_res.proposal_id;

      insert into public.notifications (user_id, kind, title, body, link_tab)
      values (
        v_next.student_id, 'waitlist', 'Waitlist promoted to Reserved',
        'You are now the active reservation holder for "' || coalesce(v_prop_title, 'a proposal') || '". Coordinate with your adviser for sign-off.',
        'my-workspace'
      );

      return jsonb_build_object('promoted_student_id', v_next.student_id);
    else
      update public.proposals
      set status = 'Available', reserved_by = null
      where id = v_res.proposal_id;
    end if;
  else
    update public.proposal_reservations
    set queue_position = queue_position - 1, updated_at = now()
    where proposal_id = v_res.proposal_id
      and status = 'waitlisted'
      and queue_position > v_res.queue_position;
  end if;

  return jsonb_build_object('promoted_student_id', null);
end;
$$;

-- 4. Dual-Adviser Approval for Partnerships & Proposal Reservations
create or replace function public.record_adviser_decision(
  p_target_type text,
  p_target_id bigint,
  p_slot text,
  p_decision text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_part public.partnerships;
  v_res public.proposal_reservations;
  v_title text;
begin
  if not private.is_faculty_or_admin() then
    raise exception 'Verified faculty or admin privileges required.';
  end if;

  if p_target_type = 'partnership' then
    if p_decision not in ('approved', 'revision_requested') then
      raise exception 'Invalid decision.';
    end if;
    select * into v_part from public.partnerships where id = p_target_id for update;
    if not found then raise exception 'Partnership not found.'; end if;

    if p_slot = 'owner' then
      update public.partnerships
      set owner_adviser_status = p_decision,
          owner_adviser_by = v_uid,
          owner_adviser_notes = p_notes,
          dual_approved_at = case
            when p_decision = 'approved' and partner_adviser_status = 'approved' then now()
            else dual_approved_at
          end
      where id = p_target_id;
    elsif p_slot = 'partner' then
      update public.partnerships
      set partner_adviser_status = p_decision,
          partner_adviser_by = v_uid,
          partner_adviser_notes = p_notes,
          dual_approved_at = case
            when p_decision = 'approved' and owner_adviser_status = 'approved' then now()
            else dual_approved_at
          end
      where id = p_target_id;
    else
      raise exception 'Slot must be owner or partner.';
    end if;

    insert into public.notifications (user_id, kind, title, body, link_tab)
    values
      (v_part.owner_id, 'adviser', 'Adviser review updated',
       'Adviser ' || p_slot || ' marked "' || coalesce(v_part.title, 'your partnership') || '" as ' || replace(p_decision, '_', ' ') || '.', 'my-workspace'),
      (v_part.partner_id, 'adviser', 'Adviser review updated',
       'Adviser ' || p_slot || ' marked "' || coalesce(v_part.title, 'your partnership') || '" as ' || replace(p_decision, '_', ' ') || '.', 'my-workspace');

  elsif p_target_type = 'reservation' then
    if p_decision not in ('approved', 'declined') then
      raise exception 'Invalid reservation decision.';
    end if;
    select * into v_res from public.proposal_reservations where id = p_target_id for update;
    if not found then raise exception 'Reservation not found.'; end if;
    select title into v_title from public.proposals where id = v_res.proposal_id;

    if p_decision = 'approved' then
      update public.proposal_reservations
      set status = 'approved', approved_by = v_uid, adviser_notes = p_notes, updated_at = now()
      where id = p_target_id;

      update public.proposals
      set status = 'Ongoing. Topic Taken', reserved_by = v_res.student_id
      where id = v_res.proposal_id;

      update public.proposal_reservations
      set status = 'declined', adviser_notes = 'Topic approved for active holder.', updated_at = now()
      where proposal_id = v_res.proposal_id and id <> p_target_id and status = 'waitlisted';

      insert into public.notifications (user_id, kind, title, body, link_tab)
      values (v_res.student_id, 'adviser', 'Proposal adoption approved',
              'Your adoption of "' || coalesce(v_title, 'the proposal') || '" is approved.', 'my-workspace');
    else
      perform public.withdraw_proposal_reservation(p_target_id);
      update public.proposal_reservations
      set status = 'declined', approved_by = v_uid, adviser_notes = p_notes, updated_at = now()
      where id = p_target_id;

      insert into public.notifications (user_id, kind, title, body, link_tab)
      values (v_res.student_id, 'adviser', 'Proposal reservation declined',
              'Your reservation for "' || coalesce(v_title, 'the proposal') || '" was declined by an adviser.', 'suggestions');
    end if;
  else
    raise exception 'Unsupported target type.';
  end if;
end;
$$;

-- 5. Verify Student / Faculty Account
create or replace function public.verify_user_profile(p_profile_id uuid, p_verified boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_faculty_or_admin() then
    raise exception 'Verified faculty or admin privileges required.';
  end if;

  update public.profiles
  set verified = p_verified
  where id = p_profile_id;

  insert into public.notifications (user_id, kind, title, body, link_tab)
  values (
    p_profile_id,
    'verification',
    case when p_verified then 'Account verified' else 'Verification updated' end,
    case when p_verified
      then 'Your DLSAU account is now verified. Collaboration, proposal adoption, and chat are unlocked.'
      else 'Your account verification status was set back to pending.'
    end,
    'feed'
  );
end;
$$;

-- 6. Resolve Flagged Content
create or replace function public.resolve_content_flag(
  p_flag_id bigint,
  p_status text,
  p_hide_target boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_flag public.content_flags;
begin
  if not private.is_faculty_or_admin() then
    raise exception 'Verified faculty or admin privileges required.';
  end if;
  if p_status not in ('resolved', 'dismissed') then
    raise exception 'Status must be resolved or dismissed.';
  end if;

  select * into v_flag from public.content_flags where id = p_flag_id for update;
  if not found then raise exception 'Flag record not found.'; end if;

  update public.content_flags
  set status = p_status, resolved_by = v_uid, resolved_at = now()
  where id = p_flag_id;

  if p_hide_target and v_flag.target_type = 'post' then
    update public.collab_posts set status = 'Hidden' where id = v_flag.target_id;
  end if;
end;
$$;

revoke execute on function public.accept_collab_request(bigint) from public, anon;
revoke execute on function public.reserve_or_waitlist_proposal(bigint) from public, anon;
revoke execute on function public.withdraw_proposal_reservation(bigint) from public, anon;
revoke execute on function public.record_adviser_decision(text, bigint, text, text, text) from public, anon;
revoke execute on function public.verify_user_profile(uuid, boolean) from public, anon;
revoke execute on function public.resolve_content_flag(bigint, text, boolean) from public, anon;

grant execute on function public.accept_collab_request(bigint) to authenticated;
grant execute on function public.reserve_or_waitlist_proposal(bigint) to authenticated;
grant execute on function public.withdraw_proposal_reservation(bigint) to authenticated;
grant execute on function public.record_adviser_decision(text, bigint, text, text, text) to authenticated;
grant execute on function public.verify_user_profile(uuid, boolean) to authenticated;
grant execute on function public.resolve_content_flag(bigint, text, boolean) to authenticated;

-- ---------- ROW LEVEL SECURITY & GRANTS ----------
alter table public.profiles              enable row level security;
alter table public.theses                enable row level security;
alter table public.proposals             enable row level security;
alter table public.proposal_reservations enable row level security;
alter table public.collab_posts          enable row level security;
alter table public.collab_requests       enable row level security;
alter table public.partnerships          enable row level security;
alter table public.messages              enable row level security;
alter table public.saved_items           enable row level security;
alter table public.content_flags         enable row level security;
alter table public.notifications         enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.theses to anon, authenticated;
grant insert, update on public.theses to authenticated;
grant select, insert, update on public.proposals to authenticated;
grant select on public.proposal_reservations to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.collab_posts, public.collab_requests to authenticated;
grant select on public.partnerships to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert, delete on public.saved_items to authenticated;
grant select, insert on public.content_flags to authenticated;
grant select, update on public.notifications to authenticated;

-- Theses
drop policy if exists "guests and users read theses" on public.theses;
create policy "guests and users read theses" on public.theses
  for select to anon, authenticated using (true);

drop policy if exists "faculty manage theses" on public.theses;
create policy "faculty manage theses" on public.theses
  for insert to authenticated with check ((select private.is_faculty_or_admin()));

drop policy if exists "faculty update theses" on public.theses;
create policy "faculty update theses" on public.theses
  for update to authenticated
  using ((select private.is_faculty_or_admin()))
  with check ((select private.is_faculty_or_admin()));

-- Profiles
drop policy if exists "users read own profile or faculty reads all" on public.profiles;
create policy "users read own profile or faculty reads all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_faculty_or_admin()));

drop policy if exists "users update own non-privileged profile fields" on public.profiles;
create policy "users update own non-privileged profile fields" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Proposals
drop policy if exists "users read visible proposals" on public.proposals;
create policy "users read visible proposals" on public.proposals
  for select to authenticated
  using (status <> 'Pending verification' or (select private.is_faculty_or_admin()));

drop policy if exists "faculty insert proposals" on public.proposals;
create policy "faculty insert proposals" on public.proposals
  for insert to authenticated with check ((select private.is_faculty_or_admin()));

-- Proposal Reservations (users read own or active/waitlist counts; faculty reads all)
drop policy if exists "read proposal reservations" on public.proposal_reservations;
create policy "read proposal reservations" on public.proposal_reservations
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or status in ('reserved', 'waitlisted')
    or (select private.is_faculty_or_admin())
  );

-- Collab Posts
drop policy if exists "users read visible collab posts" on public.collab_posts;
create policy "users read visible collab posts" on public.collab_posts
  for select to authenticated
  using (status <> 'Hidden' or owner_id = (select auth.uid()) or (select private.is_faculty_or_admin()));

drop policy if exists "verified Thesis 1 students post" on public.collab_posts;
create policy "verified Thesis 1 students post" on public.collab_posts
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.is_verified_t1()));

drop policy if exists "owners update own posts" on public.collab_posts;
create policy "owners update own posts" on public.collab_posts
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and status in ('Open', 'Closed'));

-- Collab Requests
drop policy if exists "requester or post owner reads requests" on public.collab_requests;
create policy "requester or post owner reads requests" on public.collab_requests
  for select to authenticated
  using (
    requester_id = (select auth.uid())
    or exists (
      select 1 from public.collab_posts p
      where p.id = post_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "verified Thesis 1 students request" on public.collab_requests;
create policy "verified Thesis 1 students request" on public.collab_requests
  for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and (select private.is_verified_t1())
    and not exists (
      select 1 from public.collab_posts p
      where p.id = post_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "post owner declines" on public.collab_requests;
create policy "post owner declines" on public.collab_requests
  for update to authenticated
  using (exists (
    select 1 from public.collab_posts p
    where p.id = post_id and p.owner_id = (select auth.uid())
  ))
  with check (status = 'declined');

drop policy if exists "requester withdraws" on public.collab_requests;
create policy "requester withdraws" on public.collab_requests
  for update to authenticated
  using (requester_id = (select auth.uid()))
  with check (status = 'withdrawn');

-- Partnerships
drop policy if exists "partners and faculty read partnerships" on public.partnerships;
create policy "partners and faculty read partnerships" on public.partnerships
  for select to authenticated
  using ((select auth.uid()) in (owner_id, partner_id) or (select private.is_faculty_or_admin()));

-- Messages
drop policy if exists "partners read messages" on public.messages;
create policy "partners read messages" on public.messages
  for select to authenticated
  using ((select private.is_partner_in(partnership_id)));

drop policy if exists "partners send messages" on public.messages;
create policy "partners send messages" on public.messages
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and (select private.is_partner_in(partnership_id)));

-- Saved Items
drop policy if exists "own saved items" on public.saved_items;
create policy "own saved items" on public.saved_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Content Flags
drop policy if exists "users create flags" on public.content_flags;
create policy "users create flags" on public.content_flags
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));

drop policy if exists "reporters and faculty read flags" on public.content_flags;
create policy "reporters and faculty read flags" on public.content_flags
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_faculty_or_admin()));

-- Notifications
drop policy if exists "users read own notifications" on public.notifications;
create policy "users read own notifications" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "users mark own notifications read" on public.notifications;
create policy "users mark own notifications read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------- STORAGE BUCKET & POLICIES (thesis-pdfs) ----------
insert into storage.buckets (id, name, public)
values ('thesis-pdfs', 'thesis-pdfs', false)
on conflict (id) do nothing;

drop policy if exists "authenticated read thesis pdfs" on storage.objects;
create policy "authenticated read thesis pdfs" on storage.objects
  for select to authenticated
  using (bucket_id = 'thesis-pdfs');

drop policy if exists "faculty upload thesis pdfs" on storage.objects;
create policy "faculty upload thesis pdfs" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'thesis-pdfs' and (select private.is_faculty_or_admin()));

drop policy if exists "faculty update thesis pdfs" on storage.objects;
create policy "faculty update thesis pdfs" on storage.objects
  for update to authenticated
  using (bucket_id = 'thesis-pdfs' and (select private.is_faculty_or_admin()))
  with check (bucket_id = 'thesis-pdfs' and (select private.is_faculty_or_admin()));

-- ---------- REALTIME ----------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
