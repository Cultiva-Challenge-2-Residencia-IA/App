alter table public.messages
  drop constraint if exists messages_agent_check;

alter table public.messages
  add constraint messages_agent_check
  check (agent in ('nutrition', 'physical', 'mental', 'study', 'geral'));
