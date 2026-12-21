create extension if not exists pgcrypto;

create table if not exists public.saboura_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null check (role in ('student', 'teacher', 'center')),
  organization_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.saboura_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  staff_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  created_at timestamptz not null default now()
);
alter table public.saboura_organizations
  add column if not exists staff_code text
  not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
create unique index if not exists saboura_organizations_staff_code_key
  on public.saboura_organizations(staff_code);

alter table public.saboura_profiles
  drop constraint if exists saboura_profiles_organization_id_fkey;
alter table public.saboura_profiles
  add constraint saboura_profiles_organization_id_fkey
  foreign key (organization_id) references public.saboura_organizations(id) on delete set null;

create table if not exists public.saboura_classes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.saboura_organizations(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  subject text not null default '',
  grade_level text not null default '',
  schedule text not null default '',
  join_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  created_at timestamptz not null default now()
);

create table if not exists public.saboura_class_members (
  class_id uuid not null references public.saboura_classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);

create table if not exists public.saboura_attendance (
  class_id uuid not null references public.saboura_classes(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  attendance_date date not null default current_date,
  status text not null check (status in ('present', 'late', 'absent', 'pending')),
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (class_id, student_id, attendance_date)
);

create table if not exists public.saboura_assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.saboura_classes(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  due_at timestamptz,
  points integer not null default 100 check (points between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.saboura_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.saboura_assignments(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  answer text not null default '',
  score integer check (score is null or score >= 0),
  feedback text not null default '',
  submitted_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

create table if not exists public.saboura_announcements (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.saboura_classes(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.saboura_resources (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.saboura_classes(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  url text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.saboura_invoices (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.saboura_classes(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  description text not null,
  amount numeric(10, 2) not null check (amount >= 0),
  due_date date,
  status text not null default 'unpaid' check (status in ('unpaid', 'paid', 'waived')),
  created_at timestamptz not null default now()
);

create table if not exists public.saboura_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.saboura_state (
  device_id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists saboura_classes_org_created_idx
  on public.saboura_classes(organization_id, created_at desc);
create index if not exists saboura_classes_owner_idx
  on public.saboura_classes(owner_id);
create index if not exists saboura_class_members_user_idx
  on public.saboura_class_members(user_id, class_id);
create index if not exists saboura_attendance_date_idx
  on public.saboura_attendance(class_id, attendance_date desc);
create index if not exists saboura_assignments_class_idx
  on public.saboura_assignments(class_id, created_at desc);
create index if not exists saboura_submissions_student_idx
  on public.saboura_submissions(student_id, submitted_at desc);
create index if not exists saboura_announcements_class_idx
  on public.saboura_announcements(class_id, created_at desc);
create index if not exists saboura_resources_class_idx
  on public.saboura_resources(class_id, created_at desc);
create index if not exists saboura_invoices_student_idx
  on public.saboura_invoices(student_id, status, due_date);

create or replace function public.saboura_can_access_class(target_class uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.saboura_classes c
    join public.saboura_profiles p on p.user_id = auth.uid()
    where c.id = target_class
      and (
        c.owner_id = auth.uid()
        or (p.role = 'center' and c.organization_id = p.organization_id)
      )
  ) or exists (
    select 1 from public.saboura_class_members m
    where m.class_id = target_class and m.user_id = auth.uid()
  );
$$;

create or replace function public.saboura_can_manage_class(target_class uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.saboura_classes c
    join public.saboura_profiles p on p.user_id = auth.uid()
    where c.id = target_class
      and (
        (c.owner_id = auth.uid() and p.role in ('teacher', 'center'))
        or (p.role = 'center' and c.organization_id = p.organization_id)
      )
  );
$$;

create or replace function public.saboura_is_org_owner(target_organization uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.saboura_organizations o
    where o.id = target_organization and o.owner_id = auth.uid()
  );
$$;

create or replace function public.saboura_is_center_owner(target_organization uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.saboura_organizations o
    join public.saboura_profiles p on p.user_id = o.owner_id
    where o.id = target_organization
      and o.owner_id = auth.uid()
      and p.role = 'center'
  );
$$;

create or replace function public.saboura_profile_visible(target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target_user = auth.uid() or exists (
    select 1
    from public.saboura_class_members mine
    join public.saboura_class_members theirs on theirs.class_id = mine.class_id
    where mine.user_id = auth.uid() and theirs.user_id = target_user
  ) or exists (
    select 1
    from public.saboura_classes c
    join public.saboura_class_members m on m.class_id = c.id
    where c.owner_id = auth.uid() and m.user_id = target_user
  ) or exists (
    select 1
    from public.saboura_profiles me
    join public.saboura_profiles colleague on colleague.organization_id = me.organization_id
    where me.user_id = auth.uid()
      and me.role = 'center'
      and colleague.user_id = target_user
  );
$$;

create or replace function public.saboura_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  selected_role text := coalesce(new.raw_user_meta_data->>'saboura_role', 'student');
  organization_name text := nullif(trim(new.raw_user_meta_data->>'organization_name'), '');
  new_organization uuid;
begin
  if selected_role not in ('student', 'teacher', 'center') then
    selected_role := 'student';
  end if;

  insert into public.saboura_profiles(user_id, display_name, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1)),
    selected_role
  )
  on conflict (user_id) do nothing;

  if selected_role in ('teacher', 'center') then
    insert into public.saboura_organizations(name, owner_id)
    values (coalesce(organization_name, 'مؤسستي التعليمية'), new.id)
    returning id into new_organization;

    update public.saboura_profiles
      set organization_id = new_organization
      where user_id = new.id and organization_id is null;
  end if;

  return new;
end;
$$;

drop trigger if exists saboura_auth_user_created on auth.users;
create trigger saboura_auth_user_created
  after insert on auth.users
  for each row execute procedure public.saboura_handle_new_user();

create or replace function public.saboura_join_class_by_code(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_class uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in is required';
  end if;
  if not exists (
    select 1 from public.saboura_profiles
    where user_id = auth.uid() and role = 'student'
  ) then
    raise exception 'Only student accounts can join by code';
  end if;

  select id into target_class
  from public.saboura_classes
  where join_code = upper(trim(p_join_code));

  if target_class is null then
    raise exception 'Class code not found';
  end if;

  insert into public.saboura_class_members(class_id, user_id)
  values (target_class, auth.uid())
  on conflict (class_id, user_id) do nothing;

  return target_class;
end;
$$;

create or replace function public.saboura_join_organization_by_code(p_staff_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_organization uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in is required';
  end if;
  if not exists (
    select 1 from public.saboura_profiles
    where user_id = auth.uid() and role = 'teacher'
  ) then
    raise exception 'Only teacher accounts can join a center';
  end if;

  select id into target_organization
  from public.saboura_organizations
  where staff_code = upper(trim(p_staff_code));
  if target_organization is null then
    raise exception 'Center code not found';
  end if;

  update public.saboura_profiles
    set organization_id = target_organization
    where user_id = auth.uid();
  return target_organization;
end;
$$;

create or replace function public.saboura_submit_assignment(p_assignment_id uuid, p_answer text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_class uuid;
  submission_id uuid;
begin
  select class_id into target_class
  from public.saboura_assignments
  where id = p_assignment_id;

  if target_class is null
    or not exists (
      select 1 from public.saboura_class_members
      where class_id = target_class and user_id = auth.uid()
    )
  then
    raise exception 'Assignment is not available to this student';
  end if;

  insert into public.saboura_submissions(assignment_id, student_id, answer)
  values (p_assignment_id, auth.uid(), trim(p_answer))
  on conflict (assignment_id, student_id)
  do update set answer = excluded.answer, submitted_at = now(), score = null, feedback = ''
  returning id into submission_id;

  return submission_id;
end;
$$;

create or replace function public.saboura_grade_submission(
  p_submission_id uuid,
  p_score integer,
  p_feedback text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_class uuid;
  max_points integer;
begin
  select a.class_id, a.points into target_class, max_points
  from public.saboura_submissions s
  join public.saboura_assignments a on a.id = s.assignment_id
  where s.id = p_submission_id;

  if target_class is null or not public.saboura_can_manage_class(target_class) then
    raise exception 'You cannot grade this submission';
  end if;
  if p_score is null or p_score < 0 or p_score > max_points then
    raise exception 'Score must be between zero and assignment points';
  end if;

  update public.saboura_submissions
    set score = p_score, feedback = coalesce(p_feedback, '')
    where id = p_submission_id;
end;
$$;

alter table public.saboura_profiles enable row level security;
alter table public.saboura_organizations enable row level security;
alter table public.saboura_classes enable row level security;
alter table public.saboura_class_members enable row level security;
alter table public.saboura_attendance enable row level security;
alter table public.saboura_assignments enable row level security;
alter table public.saboura_submissions enable row level security;
alter table public.saboura_announcements enable row level security;
alter table public.saboura_resources enable row level security;
alter table public.saboura_invoices enable row level security;
alter table public.saboura_workspaces enable row level security;

drop policy if exists "saboura profiles visible to class" on public.saboura_profiles;
create policy "saboura profiles visible to class"
  on public.saboura_profiles for select to authenticated
  using (public.saboura_profile_visible(user_id));
drop policy if exists "saboura profile owner update" on public.saboura_profiles;
create policy "saboura profile owner update"
  on public.saboura_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "saboura organization member read" on public.saboura_organizations;
create policy "saboura organization member read"
  on public.saboura_organizations for select to authenticated
  using (
    owner_id = auth.uid()
    or exists (
      select 1 from public.saboura_profiles p
      where p.user_id = auth.uid() and p.organization_id = saboura_organizations.id
    )
    or exists (
    select 1 from public.saboura_classes c
      where c.organization_id = saboura_organizations.id and public.saboura_can_access_class(c.id)
    )
  );
drop policy if exists "saboura organization owner update" on public.saboura_organizations;
create policy "saboura organization owner update"
  on public.saboura_organizations for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "saboura class member read" on public.saboura_classes;
create policy "saboura class member read"
  on public.saboura_classes for select to authenticated
  using (public.saboura_can_access_class(id));
drop policy if exists "saboura teacher create class" on public.saboura_classes;
create policy "saboura teacher create class"
  on public.saboura_classes for insert to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.saboura_organizations o
      where o.id = organization_id
        and (
          o.owner_id = auth.uid()
          or exists (
            select 1 from public.saboura_profiles p
            where p.user_id = auth.uid()
              and p.organization_id = organization_id
              and p.role in ('teacher', 'center')
          )
        )
    )
  );
drop policy if exists "saboura teacher manage class" on public.saboura_classes;
create policy "saboura teacher manage class"
  on public.saboura_classes for update to authenticated
  using (public.saboura_can_manage_class(id))
  with check (
    public.saboura_can_manage_class(id)
    and exists (
      select 1 from public.saboura_organizations o
      where o.id = organization_id
        and (
          o.owner_id = auth.uid()
          or exists (
            select 1 from public.saboura_profiles p
            where p.user_id = auth.uid()
              and p.organization_id = organization_id
              and p.role in ('teacher', 'center')
          )
        )
    )
  );
drop policy if exists "saboura teacher delete class" on public.saboura_classes;
create policy "saboura teacher delete class"
  on public.saboura_classes for delete to authenticated
  using (public.saboura_can_manage_class(id));

drop policy if exists "saboura class members visible" on public.saboura_class_members;
create policy "saboura class members visible"
  on public.saboura_class_members for select to authenticated
  using (user_id = auth.uid() or public.saboura_can_manage_class(class_id));

drop policy if exists "saboura attendance visible" on public.saboura_attendance;
create policy "saboura attendance visible"
  on public.saboura_attendance for select to authenticated
  using (student_id = auth.uid() or public.saboura_can_manage_class(class_id));
drop policy if exists "saboura teacher attendance insert" on public.saboura_attendance;
create policy "saboura teacher attendance insert"
  on public.saboura_attendance for insert to authenticated
  with check (
    public.saboura_can_manage_class(class_id)
    and exists (
      select 1 from public.saboura_class_members m
      where m.class_id = saboura_attendance.class_id
        and m.user_id = saboura_attendance.student_id
    )
  );
drop policy if exists "saboura teacher attendance update" on public.saboura_attendance;
create policy "saboura teacher attendance update"
  on public.saboura_attendance for update to authenticated
  using (public.saboura_can_manage_class(class_id))
  with check (
    public.saboura_can_manage_class(class_id)
    and exists (
      select 1 from public.saboura_class_members m
      where m.class_id = saboura_attendance.class_id
        and m.user_id = saboura_attendance.student_id
    )
  );

drop policy if exists "saboura assignments visible" on public.saboura_assignments;
create policy "saboura assignments visible"
  on public.saboura_assignments for select to authenticated
  using (public.saboura_can_access_class(class_id));
drop policy if exists "saboura teacher assignment insert" on public.saboura_assignments;
create policy "saboura teacher assignment insert"
  on public.saboura_assignments for insert to authenticated
  with check (created_by = auth.uid() and public.saboura_can_manage_class(class_id));
drop policy if exists "saboura teacher assignment update" on public.saboura_assignments;
create policy "saboura teacher assignment update"
  on public.saboura_assignments for update to authenticated
  using (public.saboura_can_manage_class(class_id))
  with check (created_by = auth.uid() and public.saboura_can_manage_class(class_id));
drop policy if exists "saboura teacher assignment delete" on public.saboura_assignments;
create policy "saboura teacher assignment delete"
  on public.saboura_assignments for delete to authenticated
  using (public.saboura_can_manage_class(class_id));

drop policy if exists "saboura submissions visible" on public.saboura_submissions;
create policy "saboura submissions visible"
  on public.saboura_submissions for select to authenticated
  using (
    student_id = auth.uid()
    or exists (
      select 1 from public.saboura_assignments a
      where a.id = assignment_id and public.saboura_can_manage_class(a.class_id)
    )
  );

drop policy if exists "saboura announcements visible" on public.saboura_announcements;
create policy "saboura announcements visible"
  on public.saboura_announcements for select to authenticated
  using (public.saboura_can_access_class(class_id));
drop policy if exists "saboura teacher announcements" on public.saboura_announcements;
create policy "saboura teacher announcements"
  on public.saboura_announcements for all to authenticated
  using (public.saboura_can_manage_class(class_id))
  with check (author_id = auth.uid() and public.saboura_can_manage_class(class_id));

drop policy if exists "saboura resources visible" on public.saboura_resources;
create policy "saboura resources visible"
  on public.saboura_resources for select to authenticated
  using (public.saboura_can_access_class(class_id));
drop policy if exists "saboura teacher resources" on public.saboura_resources;
create policy "saboura teacher resources"
  on public.saboura_resources for all to authenticated
  using (public.saboura_can_manage_class(class_id))
  with check (created_by = auth.uid() and public.saboura_can_manage_class(class_id));

drop policy if exists "saboura invoices visible" on public.saboura_invoices;
create policy "saboura invoices visible"
  on public.saboura_invoices for select to authenticated
  using (
    student_id = auth.uid()
    or exists (
      select 1 from public.saboura_classes c
      where c.id = class_id and public.saboura_is_center_owner(c.organization_id)
    )
  );
drop policy if exists "saboura center manage invoices" on public.saboura_invoices;
create policy "saboura center manage invoices"
  on public.saboura_invoices for all to authenticated
  using (
    exists (
      select 1 from public.saboura_classes c
      join public.saboura_class_members m
        on m.class_id = c.id and m.user_id = saboura_invoices.student_id
      where c.id = saboura_invoices.class_id
        and public.saboura_is_center_owner(c.organization_id)
    )
  )
  with check (
    exists (
      select 1 from public.saboura_classes c
      join public.saboura_class_members m
        on m.class_id = c.id and m.user_id = saboura_invoices.student_id
      where c.id = saboura_invoices.class_id
        and public.saboura_is_center_owner(c.organization_id)
    )
  );

drop policy if exists "saboura own workspace" on public.saboura_workspaces;
create policy "saboura own workspace"
  on public.saboura_workspaces for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.saboura_student_visible(target_student uuid, target_class uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.saboura_class_members
    where class_id = target_class and user_id = target_student
  );
$$;

grant usage on schema public to authenticated, anon;
revoke all on public.saboura_profiles, public.saboura_organizations,
  public.saboura_classes, public.saboura_class_members, public.saboura_attendance,
  public.saboura_assignments, public.saboura_submissions, public.saboura_announcements,
  public.saboura_resources, public.saboura_invoices, public.saboura_workspaces,
  public.saboura_state from public, anon, authenticated;
grant select on public.saboura_profiles to authenticated;
grant update (display_name) on public.saboura_profiles to authenticated;
grant select, update on public.saboura_organizations to authenticated;
grant select, insert, update, delete on public.saboura_classes to authenticated;
grant select on public.saboura_class_members to authenticated;
grant select, insert, update on public.saboura_attendance to authenticated;
grant select, insert, update, delete on public.saboura_assignments to authenticated;
grant select on public.saboura_submissions to authenticated;
grant select, insert, delete on public.saboura_announcements to authenticated;
grant select, insert, delete on public.saboura_resources to authenticated;
grant select, insert, update, delete on public.saboura_invoices to authenticated;
grant select, insert, update on public.saboura_workspaces to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on function public.saboura_can_access_class(uuid) from public, anon;
revoke all on function public.saboura_can_manage_class(uuid) from public, anon;
revoke all on function public.saboura_is_org_owner(uuid) from public, anon;
revoke all on function public.saboura_is_center_owner(uuid) from public, anon;
revoke all on function public.saboura_profile_visible(uuid) from public, anon;
revoke all on function public.saboura_join_class_by_code(text) from public, anon;
revoke all on function public.saboura_join_organization_by_code(text) from public, anon;
revoke all on function public.saboura_submit_assignment(uuid, text) from public, anon;
revoke all on function public.saboura_grade_submission(uuid, integer, text) from public, anon;
grant execute on function public.saboura_can_access_class(uuid) to authenticated;
grant execute on function public.saboura_can_manage_class(uuid) to authenticated;
grant execute on function public.saboura_is_org_owner(uuid) to authenticated;
grant execute on function public.saboura_is_center_owner(uuid) to authenticated;
grant execute on function public.saboura_profile_visible(uuid) to authenticated;
grant execute on function public.saboura_join_class_by_code(text) to authenticated;
grant execute on function public.saboura_join_organization_by_code(text) to authenticated;
grant execute on function public.saboura_submit_assignment(uuid, text) to authenticated;
grant execute on function public.saboura_grade_submission(uuid, integer, text) to authenticated;

alter table public.saboura_state enable row level security;
drop policy if exists "allow saboura device read" on public.saboura_state;
drop policy if exists "allow saboura device upsert" on public.saboura_state;
drop policy if exists "allow saboura device update" on public.saboura_state;
drop policy if exists "saboura authenticated own legacy state" on public.saboura_state;
create policy "saboura authenticated own legacy state"
  on public.saboura_state for all to authenticated
  using (device_id = auth.uid()::text)
  with check (device_id = auth.uid()::text);
revoke all on public.saboura_state from anon;
grant select, insert, update on public.saboura_state to authenticated;
