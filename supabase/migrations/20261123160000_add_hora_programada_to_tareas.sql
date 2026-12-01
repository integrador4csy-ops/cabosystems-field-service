-- Add optional hora_programada to tareas table for exact hour task scheduling
ALTER TABLE tareas ADD COLUMN IF NOT EXISTS hora_programada time without time zone;
