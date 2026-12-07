-- Job files (SRS FR-TEC-4). The browser uploads straight to Storage under the
-- storage.objects policy, then calls register_attachment. Type and size are
-- read from Storage's own object metadata, never from what the browser says.
-- Most objects a job folder may hold: 6 attachments, a receipt, and room for a
-- few retries. Caps orphaned uploads (an upload whose registration failed).
create function private.folder_object_count(p_order_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects o
  where o.bucket_id = 'job-files' and o.name like 'orders/' || p_order_id::text || '/%'
$$;

grant execute on function private.folder_object_count(uuid) to authenticated;

-- ---------------------------------------------------------------- register_attachment
create function public.register_attachment(p_order_id uuid, p_storage_path text)
returns table (id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_order public.orders;
  v_id uuid;
  v_mime text;
  v_size bigint;
  v_max_files integer := coalesce((select (value #>> '{}')::integer from public.app_config where key = 'attachments.max_files'), 6);
  v_max_image_mb integer := coalesce((select (value #>> '{}')::integer from public.app_config where key = 'attachments.max_image_mb'), 10);
  v_max_video_mb integer := coalesce((select (value #>> '{}')::integer from public.app_config where key = 'attachments.max_video_mb'), 50);
begin
  perform private.require_role(array['technician', 'admin']::public.user_role[]);
  v_order := private.lock_order(p_order_id);
  -- Technicians only for their own job; an admin attaching acts as an override.
  perform private.require_job_actor(v_order, case when private.current_app_role() = 'admin' then 'admin upload' end);
  perform private.require_status(v_order, array['assigned', 'in_progress']::public.order_status[]);

  if private.order_id_from_path(p_storage_path) is distinct from p_order_id then
    perform private.fail('VALIDATION', 'File must be uploaded to this order''s folder');
  end if;
  select o.metadata ->> 'mimetype', (o.metadata ->> 'size')::bigint
    into v_mime, v_size
  from storage.objects o
  where o.bucket_id = 'job-files' and o.name = p_storage_path;
  if not found then
    perform private.fail('VALIDATION', 'File upload not found; try uploading again');
  end if;

  if v_mime is null or v_mime not in (
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'video/mp4', 'video/quicktime', 'application/pdf'
  ) then
    perform private.fail('VALIDATION', 'Only photos, videos and PDFs can be attached');
  end if;
  if v_size is null or v_size <= 0
     or v_size > (case when v_mime like 'video/%' then v_max_video_mb else v_max_image_mb end)::bigint * 1024 * 1024 then
    perform private.fail('VALIDATION', format('File is too large (photos and PDFs up to %s MB, videos up to %s MB)', v_max_image_mb, v_max_video_mb));
  end if;
  if (select count(*) from public.attachments a where a.order_id = p_order_id) >= v_max_files then
    perform private.fail('CONFLICT', format('A job can have at most %s files', v_max_files));
  end if;

  perform private.set_audit_context(null);
  insert into public.attachments (order_id, storage_path, mime, size_bytes, uploaded_by)
  values (p_order_id, p_storage_path, v_mime, v_size::integer, auth.uid())
  on conflict (storage_path) do nothing
  returning attachments.id into v_id;
  if v_id is null then
    select a.id into v_id from public.attachments a where a.storage_path = p_storage_path;
  end if;

  return query select v_id;
end
$$;

revoke execute on function public.register_attachment(uuid, text) from public, anon;

grant execute on function public.register_attachment(uuid, text) to authenticated;
