/*
# Move pg_net Extension from public to extensions Schema

## Problem
The `pg_net` extension was installed in the `public` schema. The
security advisor recommends moving it to a dedicated schema.

## Changes
1. Drop `pg_net` from `public` (CASCADE removes dependent objects).
2. Create `extensions` schema if needed.
3. Re-create `pg_net` in `extensions`.
4. Use `cron.alter_job` to update the cron job command to use
   `extensions.net.http_post()`.

## Notes
- The extension only provides functions — no data is lost.
- `cron.alter_job` is called with only job_id, schedule, command,
  and active to avoid the superuser requirement on username/database.
*/

DROP EXTENSION IF EXISTS pg_net CASCADE;

CREATE SCHEMA IF NOT EXISTS extensions;

CREATE EXTENSION pg_net SCHEMA extensions;

SELECT cron.alter_job(
  job_id := 2,
  schedule := '*/5 * * * *',
  command := $cmd$
SELECT extensions.net.http_post(
  url := 'https://ypzwzpfqalrbnqbeszkk.supabase.co/functions/v1/send-notifications',
  headers := '{"Content-Type": "application/json"}'::jsonb,
  body := '{}'::jsonb,
  timeout_milliseconds := 30000
);
$cmd$,
  active := true
);
