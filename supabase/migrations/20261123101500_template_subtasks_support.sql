-- Migration: Support 3-level templates (Fases -> Tareas -> Subtareas)
-- Updates apply_project_task_template to create subtareas when defined within template tasks.

CREATE OR REPLACE FUNCTION public.apply_project_task_template(
  p_proyecto_id uuid,
  p_plantilla_id text,
  p_version integer,
  p_etapas integer[]
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
declare
  template public.project_task_templates%rowtype;
  application public.project_task_template_applications%rowtype;
  stage jsonb;
  selected jsonb;
  fase_id uuid;
  task_id uuid;
  task_elem record;
  sub_elem record;
  task_title text;
  subtask_array jsonb;
  fase_count integer;
  task_count integer := 0;
  sub_count integer := 0;
begin
  if not private.project_admin() then
    raise exception 'Solo administradores activos pueden aplicar plantillas' using errcode='42501';
  end if;

  perform 1 from public.proyectos where id=p_proyecto_id for update;
  if not found then
    raise exception 'Villa no disponible' using errcode='42501';
  end if;

  select * into application from public.project_task_template_applications
    where proyecto_id=p_proyecto_id and plantilla_id=p_plantilla_id;
  if found then
    return jsonb_build_object(
      'alreadyApplied', true,
      'fases', coalesce(application.fases_creadas, application.tareas_creadas),
      'tasks', coalesce(application.tareas_creadas, application.subtareas_creadas),
      'subtasks', coalesce(application.subtareas_creadas, 0)
    );
  end if;

  select * into template from public.project_task_templates where id=p_plantilla_id for share;
  if not found then
    raise exception 'Plantilla no disponible' using errcode='22023';
  end if;

  if p_version is distinct from template.version then
    raise exception 'La plantilla cambio; vuelve a cargarla' using errcode='40001';
  end if;

  if p_etapas is null or cardinality(p_etapas)=0 or cardinality(p_etapas)>100
    or array_position(p_etapas,null) is not null
    or cardinality(p_etapas)<>(select count(distinct value) from unnest(p_etapas) value)
    or exists(select 1 from unnest(p_etapas) n where not exists(select 1 from jsonb_array_elements(template.etapas) s where (s->>'number')::integer=n)) then
    raise exception 'Seleccion de etapas invalida' using errcode='22023';
  end if;

  select jsonb_agg(value order by (value->>'number')::integer), count(*)::integer
    into selected, fase_count
    from jsonb_array_elements(template.etapas) where (value->>'number')::integer=any(p_etapas);

  -- Count total tasks and subtasks
  for stage in select value from jsonb_array_elements(selected) loop
    for task_elem in select value from jsonb_array_elements(coalesce(stage->'subtasks', '[]'::jsonb)) loop
      task_count := task_count + 1;
      if jsonb_typeof(task_elem.value) = 'object' and (task_elem.value ? 'subtasks') then
        sub_count := sub_count + jsonb_array_length(task_elem.value->'subtasks');
      end if;
    end loop;
  end loop;

  insert into public.project_task_template_applications(
    proyecto_id, plantilla_id, version, contenido, tareas_creadas, subtareas_creadas, fases_creadas
  ) values (
    p_proyecto_id, template.id, template.version, selected, task_count, sub_count, fase_count
  ) returning * into application;

  -- Create Fases (Level 1), Tasks (Level 2), and Subtasks (Level 3)
  for stage in select value from jsonb_array_elements(selected) loop
    insert into public.fases(proyecto_id, titulo, orden, estatus)
      values (
        p_proyecto_id,
        (stage->>'number')||'. '||btrim(stage->>'title'),
        (stage->>'number')::integer,
        'pendiente'
      )
      returning id into fase_id;

    for task_elem in select value, ordinality from jsonb_array_elements(coalesce(stage->'subtasks', '[]'::jsonb)) with ordinality loop
      if jsonb_typeof(task_elem.value) = 'string' then
        task_title := task_elem.value #>> '{}';
        subtask_array := '[]'::jsonb;
      else
        task_title := coalesce(task_elem.value->>'title', '');
        subtask_array := coalesce(task_elem.value->'subtasks', '[]'::jsonb);
      end if;

      insert into public.tareas(proyecto_id, fase_id, titulo, estatus, asignado_a, fecha_programada, prioridad, orden_plantilla)
        values (
          p_proyecto_id,
          fase_id,
          (stage->>'number')||'.'||task_elem.ordinality||' '||btrim(task_title),
          'pendiente',
          null,
          null,
          'media',
          task_elem.ordinality::integer
        )
        returning id into task_id;

      -- If task has checklist subtasks, insert them into public.subtareas
      if jsonb_array_length(subtask_array) > 0 then
        for sub_elem in select value, ordinality from jsonb_array_elements_text(subtask_array) with ordinality loop
          insert into public.subtareas(tarea_id, titulo, completada, orden_plantilla)
            values (
              task_id,
              (stage->>'number')||'.'||task_elem.ordinality||'.'||sub_elem.ordinality||' '||btrim(sub_elem.value),
              false,
              sub_elem.ordinality::integer
            );
        end loop;
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'alreadyApplied', false,
    'fases', fase_count,
    'tasks', task_count,
    'subtasks', sub_count
  );
end;
$function$;
