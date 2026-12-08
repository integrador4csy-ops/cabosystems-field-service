import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://nyqlfgnblkmijxspkvpi.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_6OFS6rAA9W6CbKGQ_h8LXw_0_9rLTwh';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

