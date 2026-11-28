-- FMEA #13: files left in Storage with no attachment record. "Remove" on a failed upload and a
-- replaced receipt used to leave the object behind, and orphans count toward the 12-object cap
-- on a job's folder. The uploader may now delete their own file while the job is open, as long
-- as nothing references it; registered attachments and recorded receipts stay put.

-- Is this Storage path an attachment or a recorded payment receipt?
create function private.is_referenced_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.attachments a where a.storage_path = p_name)
      or exists (select 1 from public.payments p where p.receipt_path = p_name)
$$;

-- The same people as may upload (the assigned technician on an open job, or an admin), but
-- without the folder cap: deleting is how a full folder makes room again.
create function private.can_remove_from(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders o
    where o.id = private.order_id_from_path(p_name)
      and o.status in ('assigned', 'in_progress')
      and (
        private.current_app_role() = 'admin'
        or (private.current_app_role() = 'technician' and o.technician_id = (select auth.uid()))
      )
  )
$$;

grant execute on function private.is_referenced_file(text), private.can_remove_from(text) to authenticated;

create policy "remove own unused job files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'job-files'
    and owner_id = (select auth.uid())::text
    and private.can_remove_from(name)
    and not private.is_referenced_file(name)
  );
