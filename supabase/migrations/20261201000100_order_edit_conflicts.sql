-- FMEA #8: two admins editing the same order at once. The later save used to win silently
-- (the row lock only serialized the writes). Each admin edit now sends the order's
-- updated_at as the editor saw it; if the order changed since, the edit is refused with
-- CONFLICT instead of overwriting. The parameter is optional, so older callers still work.

create function private.require_unchanged(p_order public.orders, p_expected timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_expected is not null and p_order.updated_at is distinct from p_expected then
    perform private.fail(
      'CONFLICT',
      'This order changed since you opened it. Reload to see the latest, then make your change again'
    );
  end if;
end
$$;

-- ---------------------------------------------------------------- update_order
drop function public.update_order(uuid, text, text, text, text, smallint, integer, text, text);

create function public.update_order(
  p_order_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_problem_description text,
  p_service_type_id smallint,
  p_quoted_sen integer,
  p_admin_notes text default null,
  p_reason text default null,
  p_expected_updated_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  perform private.require_role(array['admin']::public.user_role[]);
  v_order := private.lock_order(p_order_id);
  perform private.require_unchanged(v_order, p_expected_updated_at);
  perform private.require_status(v_order, array['new', 'assigned', 'in_progress']::public.order_status[]);
  if v_order.status = 'in_progress' then
    perform private.require_text(p_reason, 'A reason for editing a job in progress', 500);
  end if;

  perform private.require_text(p_customer_name, 'Customer name', 120);
  perform private.require_text(p_customer_address, 'Address', 200);
  perform private.require_text(p_problem_description, 'Problem description', 2000);
  perform private.optional_text(p_admin_notes, 'Admin notes', 2000);
  if p_customer_phone is null or p_customer_phone !~ '^60[0-9]{8,10}$' then
    perform private.fail('VALIDATION', 'Phone must be a Malaysian number stored as 60XXXXXXXXX');
  end if;
  if p_quoted_sen is null or p_quoted_sen < 0 then
    perform private.fail('VALIDATION', 'Quoted price must be zero or more');
  end if;
  if not exists (select 1 from public.service_types st where st.id = p_service_type_id and st.active) then
    perform private.fail('VALIDATION', 'Unknown service type');
  end if;

  perform private.set_audit_context(p_reason);
  update public.orders
  set customer_name = btrim(p_customer_name),
      customer_phone = p_customer_phone,
      customer_address = btrim(p_customer_address),
      problem_description = btrim(p_problem_description),
      service_type_id = p_service_type_id,
      quoted_sen = p_quoted_sen,
      admin_notes = private.optional_text(p_admin_notes, 'Admin notes', 2000)
  where id = p_order_id;
end
$$;

-- ---------------------------------------------------------------- assign_order
drop function public.assign_order(uuid, uuid, text);

create function public.assign_order(
  p_order_id uuid,
  p_technician_id uuid,
  p_reason text default null,
  p_expected_updated_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  perform private.require_role(array['admin']::public.user_role[]);
  v_order := private.lock_order(p_order_id);
  perform private.require_unchanged(v_order, p_expected_updated_at);
  -- In Progress is the agreed admin override (reason required below), e.g. a
  -- technician falls sick mid-job; once Job Done the technician is fixed.
  perform private.require_status(v_order, array['new', 'assigned', 'in_progress']::public.order_status[]);
  perform private.require_active_technician(p_technician_id);

  if v_order.status <> 'new' then
    if v_order.technician_id = p_technician_id then
      return;
    end if;
    perform private.require_text(p_reason, 'A reason for reassigning');
  end if;

  perform private.set_audit_context(p_reason);
  update public.orders
  set technician_id = p_technician_id,
      assigned_by = auth.uid(),
      status = case when status = 'new' then 'assigned'::public.order_status else status end
  where id = p_order_id;
end
$$;

-- ---------------------------------------------------------------- reschedule_order
drop function public.reschedule_order(uuid, timestamptz, text);

create function public.reschedule_order(
  p_order_id uuid,
  p_scheduled_at timestamptz,
  p_reason text,
  p_expected_updated_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  perform private.require_role(array['admin']::public.user_role[]);
  v_order := private.lock_order(p_order_id);
  perform private.require_unchanged(v_order, p_expected_updated_at);
  perform private.require_status(v_order, array['new', 'assigned']::public.order_status[]);
  perform private.require_text(p_reason, 'A reason for rescheduling');
  if p_scheduled_at is null then
    perform private.fail('VALIDATION', 'Scheduled time is required');
  end if;

  perform private.set_audit_context(p_reason);
  update public.orders
  set scheduled_at = p_scheduled_at,
      reschedule_count = reschedule_count + 1
  where id = p_order_id;
end
$$;

-- ---------------------------------------------------------------- privileges
revoke execute on function private.require_unchanged(public.orders, timestamptz)
  from public, anon, authenticated;
revoke execute on function
  public.update_order(uuid, text, text, text, text, smallint, integer, text, text, timestamptz),
  public.assign_order(uuid, uuid, text, timestamptz),
  public.reschedule_order(uuid, timestamptz, text, timestamptz)
from public, anon;
grant execute on function
  public.update_order(uuid, text, text, text, text, smallint, integer, text, text, timestamptz),
  public.assign_order(uuid, uuid, text, timestamptz),
  public.reschedule_order(uuid, timestamptz, text, timestamptz)
to authenticated;
