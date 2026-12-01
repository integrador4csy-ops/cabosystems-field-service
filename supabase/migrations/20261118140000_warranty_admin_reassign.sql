-- Allow warranty managers (administrators) to reassign the responsible user on a warranty case.
-- Creation sets the responsible user automatically; non-managers cannot change it.
create or replace function private.prepare_warranty_case()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if new.responsible_id is distinct from old.responsible_id then
      if not (select private.warranty_manager()) then
        raise exception 'Solo un administrador puede reasignar el caso de garantía' using errcode='42501';
      end if;
    end if;
    if new.created_at is distinct from old.created_at
      or new.case_number is distinct from old.case_number then
      raise exception 'La identidad del caso de garantía no se puede modificar' using errcode='22023';
    end if;
    new.updated_at := now();
  end if;
  if new.status in ('resolved','rejected') then
    new.closed_at := case when tg_op='UPDATE' then coalesce(old.closed_at, now()) else now() end;
  else
    new.closed_at := null;
  end if;
  return new;
end;
$$;

revoke all on function private.prepare_warranty_case() from public, anon, authenticated;
