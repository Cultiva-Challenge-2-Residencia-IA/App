alter table public.messages
  add column actions jsonb not null default '[]'::jsonb
    check (
      jsonb_typeof(actions) = 'array'
      and jsonb_array_length(actions) <= 10
      and octet_length(actions::text) <= 20000
    );
