-- Allow admins to delete custom templates (excluding base 'csy-general' template)
grant delete on public.project_task_templates to authenticated;

drop policy if exists task_templates_admin_delete on public.project_task_templates;
create policy task_templates_admin_delete on public.project_task_templates
  for delete to authenticated
  using ((select private.project_admin()) and id <> 'csy-general');
