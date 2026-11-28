-- The AI's flags tool now sends the model totals by severity and rule plus the
-- ten most serious flags (src/features/ai/tools.ts), so the function may return
-- more rows for those totals to be right. Only the row cap changes (50 -> 500).

create or replace function public.ai_flags_summary(p_from date, p_to date, p_severity text, p_status text)
returns table (
  order_no text, severity text, status text, rule_code text, technician_name text,
  raised_at timestamptz
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_range record;
  v_technician uuid := private.ai_scope_technician(null);
begin
  perform private.require_role(array['admin', 'manager', 'technician']::public.user_role[]);
  v_range := private.ai_period(p_from, p_to);
  if p_severity is not null and p_severity not in ('high', 'medium', 'low') then
    perform private.fail('VALIDATION', 'Severity is high, medium or low');
  end if;
  if p_status is not null and p_status not in ('open', 'resolved') then
    perform private.fail('VALIDATION', 'Status is open or resolved');
  end if;
  return query
  select o.order_no, f.severity::text, f.status::text, coalesce(f.rule_code, 'manual'),
         p.full_name, f.raised_at
  from public.flags f
  join public.orders o on o.id = f.order_id
  left join public.profiles p on p.id = o.technician_id
  where f.raised_at >= v_range.p_start and f.raised_at < v_range.p_end
    and (v_technician is null or o.technician_id = v_technician)
    and (p_severity is null or f.severity::text = p_severity)
    and (p_status is null or f.status::text = p_status)
  order by f.severity, f.raised_at desc
  limit 500;
end
$$;
