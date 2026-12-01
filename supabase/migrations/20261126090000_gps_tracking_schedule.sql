-- Company-wide GPS active hours & days configuration.
-- Editable only by active administrators; readable by all authenticated users so devices enforce the schedule.

CREATE TABLE IF NOT EXISTS public.gps_tracking_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  schedule_enabled BOOLEAN NOT NULL DEFAULT false,
  start_time TEXT NOT NULL DEFAULT '08:00' CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time TEXT NOT NULL DEFAULT '18:00' CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  active_days INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5,6}' CHECK (
    active_days <@ ARRAY[0, 1, 2, 3, 4, 5, 6]
    AND (NOT schedule_enabled OR COALESCE(array_length(active_days, 1), 0) > 0)
  ),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

INSERT INTO public.gps_tracking_config (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.gps_tracking_config ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.gps_tracking_config TO authenticated;

DROP POLICY IF EXISTS gps_tracking_config_read ON public.gps_tracking_config;
CREATE POLICY gps_tracking_config_read ON public.gps_tracking_config
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS gps_tracking_config_admin_write ON public.gps_tracking_config;
CREATE POLICY gps_tracking_config_admin_write ON public.gps_tracking_config
  FOR ALL TO authenticated
  USING ((select private.project_admin()))
  WITH CHECK ((select private.project_admin()));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'gps_tracking_config'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.gps_tracking_config;
  END IF;
END $$;
