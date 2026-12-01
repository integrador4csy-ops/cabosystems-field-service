import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../../cabosystems-web/package.json', import.meta.url));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_user::text $$;
    grant usage on schema public,auth to anon,authenticated;
    grant execute on function auth.uid(),auth.role() to anon,authenticated;

    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean not null default false,
      file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id bigint generated always as identity primary key,bucket_id text not null,
      name text not null,owner_id uuid);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated,anon;
    grant select,insert,delete on storage.objects to authenticated,anon;
  `);

  await db.exec(readFileSync(new URL('../migrations/001_initial_schema.sql', import.meta.url), 'utf8'));
  await db.exec(`
    alter table public.proyectos rename column unidad to villa;
    alter table public.tareas alter column asignado_a drop not null;
    alter table public.profiles add column avatar_url text;
    grant select,insert,update,delete on all tables in schema public to authenticated,anon;
    grant execute on function public.get_my_role() to authenticated,anon;
    create policy legacy_tasks_all on tareas for all using(true) with check(true);
    create policy legacy_subtasks_all on subtareas for all using(true) with check(true);
  `);

  let chatMigration = readFileSync(new URL('../migrations/003_chat_system.sql', import.meta.url), 'utf8');
  chatMigration = chatMigration.split('-- HABILITAR SUPABASE REALTIME')[0];
  await db.exec(chatMigration);
  await db.exec(readFileSync(new URL('../migrations/20261015215504_project_hierarchy_and_access.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../migrations/20261029220523_task_activity_reports.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../migrations/20261102180000_chat_villa_link.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../migrations/20261102210000_chat_task_activity_system_messages.sql', import.meta.url), 'utf8'));

  // Seed sample users: 2 admins, 1 technician
  const admin1 = '11111111-1111-1111-1111-111111111111';
  const admin2 = '22222222-2222-2222-2222-222222222222';
  const tech1 = '33333333-3333-3333-3333-333333333333';

  await db.exec(`
    insert into auth.users (id, email) values
      ('${admin1}', 'admin1@cabosystems.com'),
      ('${admin2}', 'admin2@cabosystems.com'),
      ('${tech1}', 'tech1@cabosystems.com');
    insert into public.profiles (id, nombre, rol, activo) values
      ('${admin1}', 'Admin Uno', 'admin', true),
      ('${admin2}', 'Admin Dos', 'admin', true),
      ('${tech1}', 'Tecnico Campo', 'instalador', true);
  `);

  // Seed existing project before migration
  const projExisting = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  await db.exec(`
    insert into public.proyectos (id, desarrollo, villa) values
      ('${projExisting}', 'Chileno Bay', 'SC 01');
  `);

  // Run the new migration
  await db.exec(readFileSync(new URL('../migrations/20261123124500_project_auto_chat_and_super_admin_access.sql', import.meta.url), 'utf8'));

  console.log('Migration executed successfully.');

  // Check 1: Existing project should now have a chat group, and both admins should be members
  const existingGroupRes = await db.query(`
    select * from public.chat_grupos where proyecto_id = '${projExisting}'
  `);
  assert.equal(existingGroupRes.rows.length, 1, 'Existing project should have 1 chat group created');
  const existingGroupId = existingGroupRes.rows[0].id;
  assert.equal(existingGroupRes.rows[0].nombre, 'Chileno Bay · SC 01');

  const existingMembersRes = await db.query(`
    select profile_id, rol from public.chat_miembros where grupo_id = '${existingGroupId}' order by profile_id
  `);
  assert.equal(existingMembersRes.rows.length, 2, 'Both admins should be members of the backfilled group');
  assert.equal(existingMembersRes.rows[0].rol, 'admin');
  assert.equal(existingMembersRes.rows[1].rol, 'admin');

  // Check 2: When a NEW project is inserted, trigger should create chat group with admins
  const projNew = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  await db.exec(`
    set "request.jwt.claim.sub"='${admin1}';
    insert into public.proyectos (id, desarrollo, villa, tecnico_id) values
      ('${projNew}', 'Maravilla', 'Villa 55', '${tech1}');
  `);

  const newGroupRes = await db.query(`
    select * from public.chat_grupos where proyecto_id = '${projNew}'
  `);
  assert.equal(newGroupRes.rows.length, 1, 'New project should automatically trigger 1 chat group');
  const newGroupId = newGroupRes.rows[0].id;
  assert.equal(newGroupRes.rows[0].nombre, 'Maravilla · Villa 55');

  const newMembersRes = await db.query(`
    select profile_id, rol from public.chat_miembros where grupo_id = '${newGroupId}' order by profile_id
  `);
  // Should have admin1, admin2, and tech1
  assert.equal(newMembersRes.rows.length, 3, 'Should have 2 admins and 1 technician');
  const memberIds = newMembersRes.rows.map(r => r.profile_id);
  assert.ok(memberIds.includes(admin1));
  assert.ok(memberIds.includes(admin2));
  assert.ok(memberIds.includes(tech1));

  // Check 3: When a generic chat group is created (not linked to a project), admins are also added
  const customGroupRes = await db.query(`
    insert into public.chat_grupos (nombre, creado_por) values ('Soporte General', '${tech1}') returning id
  `);
  const customGroupId = customGroupRes.rows[0].id;
  const customMembersRes = await db.query(`
    select profile_id, rol from public.chat_miembros where grupo_id = '${customGroupId}' and rol = 'admin'
  `);
  assert.equal(customMembersRes.rows.length, 2, 'Admins should be automatically added to any newly created group');

  console.log('All local tests passed 100%!');
} catch (err) {
  console.error('Test error:', err);
  process.exit(1);
} finally {
  await db.close();
}
