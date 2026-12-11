begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(11);

insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000041', 'chat-action-a@example.test'),
  ('10000000-0000-4000-8000-000000000042', 'chat-action-b@example.test');
set local role authenticated;
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000041';

insert into public.tasks (id, label, due_date, category)
values ('20000000-0000-4000-8000-000000000041', 'Revisar', '2026-12-12', 'Estudos');
insert into public.messages (id, agent, role, content, actions) values
  ('30000000-0000-4000-8000-000000000041', 'geral', 'assistant', 'Ações de teste',
    '[
      {"tipo":"tarefa.remover","argumentos":{"id":"20000000-0000-4000-8000-000000000041"}},
      {"tipo":"tarefa.concluir","argumentos":{"id":"20000000-0000-4000-8000-000000000041"}},
      {"tipo":"agua.registrar","argumentos":{"amount":2}}
    ]');
create temporary table chat_action_snapshot as select to_jsonb(t) as original from public.tasks t;
create temporary table chat_action_receipts (kind text primary key, receipt jsonb);

select is((select count(*) from public.tasks), 1::bigint, 'propostas ficam pendentes até confirmar');
select throws_ok($q$select public.decide_chat_action('30000000-0000-4000-8000-000000000041', 0, 'confirm',
  '{"id":"20000000-0000-4000-8000-000000000041"}', (select original from chat_action_snapshot))$q$,
  'P0001', 'Revise os dados e confirme a ação.', 'exclusão exige confirmação reforçada');
insert into chat_action_receipts select 'delete', public.decide_chat_action('30000000-0000-4000-8000-000000000041',
  0, 'confirm', '{"id":"20000000-0000-4000-8000-000000000041"}',
  (select original from chat_action_snapshot), destructive_confirmed => true) -> 'undo';
select is((select count(*) from public.tasks), 0::bigint, 'exclusão confirmada apaga a tarefa');
select throws_ok($q$select public.decide_chat_action('30000000-0000-4000-8000-000000000041', 1, 'confirm',
  '{"id":"20000000-0000-4000-8000-000000000041"}', (select original from chat_action_snapshot))$q$,
  'P0001', 'O registro não foi encontrado.', 'alvo ausente deixa a ação pendente');
select lives_ok($q$select public.decide_chat_action('30000000-0000-4000-8000-000000000041', 0, 'undo',
  receipt => (select receipt from chat_action_receipts where kind = 'delete'))$q$, 'desfaz a exclusão');
select is((select to_jsonb(t) from public.tasks t), (select original from chat_action_snapshot),
  'desfazer restaura todos os campos');
select is((select count(*) from public.events where type = 'task.created'), 1::bigint, 'restauração conserva o evento original');

insert into chat_action_receipts select 'complete', public.decide_chat_action('30000000-0000-4000-8000-000000000041',
  1, 'confirm', '{"id":"20000000-0000-4000-8000-000000000041"}', (select original from chat_action_snapshot)) -> 'undo';
select lives_ok($q$select public.decide_chat_action('30000000-0000-4000-8000-000000000041', 1, 'undo',
  receipt => (select receipt from chat_action_receipts where kind = 'complete'))$q$, 'desfaz a conclusão');
select is((select count(*) from public.events where type in ('task.completed', 'task.reopened')),
  0::bigint, 'desfazer remove o evento da conclusão');

do $$
begin
  perform public.decide_chat_action('30000000-0000-4000-8000-000000000041', 2, 'confirm',
    '{"amount":2}', local_day => '2026-12-10');
  perform public.decide_chat_action('30000000-0000-4000-8000-000000000041', 2, 'confirm',
    '{"amount":2}', local_day => '2026-12-10');
end $$;
select is((select count(*) from public.events where type = 'water.logged'), 1::bigint, 'repetir a confirmação grava uma vez');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000042';
select throws_ok($q$select public.decide_chat_action('30000000-0000-4000-8000-000000000041', 2, 'ignore')$q$,
  'P0001', 'Esta ação não está mais disponível. Atualize a conversa.', 'outra conta não decide a ação');
select * from finish();
rollback;
