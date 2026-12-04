alter table public.messages
  add column response_type text check (response_type is null or length(btrim(response_type)) between 1 and 80),
  add column response_id text check (response_id is null or length(btrim(response_id)) between 1 and 200),
  add column citations jsonb check (
    citations is null
    or (jsonb_typeof(citations) = 'array' and octet_length(citations::text) <= 20000)
  );
