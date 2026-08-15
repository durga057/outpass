ALTER TABLE public.outpass_requests ADD COLUMN IF NOT EXISTS faculty_forwarded_at timestamptz, ADD COLUMN IF NOT EXISTS hod_forwarded_at timestamptz;
