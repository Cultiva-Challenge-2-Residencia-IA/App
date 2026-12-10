alter table public.messages
  add column action_response_id text
  check (action_response_id ~ '^[A-Za-z0-9_-]{1,100}$');

-- A decisão, a alteração do registro e o recibo de desfazer são atômicos.
-- O recibo completo fica em memória no app, fora do histórico de mensagens.
create function public.decide_chat_action(
  message_id uuid, action_index integer, decision text,
  arguments jsonb default null, expected jsonb default null, local_day date default null,
  meal jsonb default null, destructive_confirmed boolean default false, receipt jsonb default null
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  msg public.messages;
  task_record public.tasks;
  event_record public.events;
  action jsonb;
  kind text;
  event_kind text;
  audit_kind text;
  audit_before uuid[] := array[]::uuid[];
  target_id uuid;
  generated_id uuid;
  old_row jsonb;
  new_row jsonb;
  result_receipt jsonb;
  until_time timestamptz;
  previous_decision text;
begin
  select * into msg from public.messages
  where id = message_id and owner = auth.uid() and role = 'assistant'
  for update;
  if not found or action_index is null or action_index not between 0 and 9 then
    raise exception 'Esta ação não está mais disponível. Atualize a conversa.';
  end if;
  action := msg.actions -> action_index;
  if action is null then
    raise exception 'Esta ação não está mais disponível. Atualize a conversa.';
  end if;

  kind := action ->> 'tipo';

  if decision = 'feedback' then
    if action ? 'feedback' then
      action := action || '{"feedbackEnviado":true}'::jsonb;
    end if;
  elsif decision = 'undo' then
    if action ->> 'decisao' = 'desfeita' then
      return jsonb_build_object('actions', msg.actions);
    end if;
    if action ->> 'decisao' is distinct from 'confirmada'
      or action ->> 'undoHash' is distinct from md5(receipt::text)
      or receipt is null
      or coalesce((action ->> 'undoUntil')::timestamptz, '-infinity') <= clock_timestamp() then
      raise exception 'O prazo para desfazer esta ação terminou.';
    end if;

    target_id := (receipt ->> 'id')::uuid;
    old_row := nullif(receipt -> 'before', 'null'::jsonb);
    new_row := nullif(receipt -> 'after', 'null'::jsonb);
    if kind like 'tarefa.%' then
      select * into task_record from public.tasks where id = target_id for update;
      if (case when found then to_jsonb(task_record) end) is distinct from new_row then
        raise exception 'A tarefa mudou desde a confirmação. Não foi possível desfazer.';
      end if;
      if old_row is null then
        delete from public.tasks where id = target_id;
      else
        task_record := jsonb_populate_record(null::public.tasks, old_row);
        audit_kind := case
          when new_row is null then 'task.created'
          when kind = 'tarefa.concluir' then 'task.reopened'
        end;
        audit_before := array(select id from public.events
          where type = audit_kind and payload ->> 'taskId' = target_id::text);
        if new_row is null then
          insert into public.tasks select task_record.*;
        else
          update public.tasks set label = task_record.label, due_date = task_record.due_date,
            due_time = task_record.due_time, category = task_record.category, done = task_record.done
          where id = target_id;
        end if;
      end if;
      -- Remova o evento da ação e o evento que o gatilho gerou ao revertê-la.
      delete from public.events
      where id = (receipt ->> 'auditId')::uuid
        or (type = audit_kind and payload ->> 'taskId' = target_id::text and id <> all(audit_before));
    else
      select * into event_record from public.events where id = target_id for update;
      if (case when found then to_jsonb(event_record) end) is distinct from new_row then
        raise exception 'O registro mudou desde a confirmação. Não foi possível desfazer.';
      end if;
      if old_row is null then
        delete from public.events where id = target_id;
      elsif new_row is null then
        event_record := jsonb_populate_record(null::public.events, old_row);
        insert into public.events select event_record.*;
      else
        update public.events set payload = old_row -> 'payload' where id = target_id;
      end if;
    end if;
    action := (action - 'undoHash' - 'undoUntil') || '{"decisao":"desfeita"}'::jsonb;
  elsif decision in ('confirm', 'ignore') then
    if action ->> 'decisao' in ('confirmada', 'ignorada', 'desfeita') then
      return jsonb_build_object('actions', msg.actions);
    end if;
    -- Serializa respostas concorrentes à mesma pergunta reenviada em outra sessão.
    perform pg_advisory_xact_lock(hashtextextended(msg.owner::text || ':' || msg.agent, 43));
    select previous_action ->> 'decisao' into previous_decision
    from public.messages question
    join public.messages prior_question
      on prior_question.owner = question.owner and prior_question.agent = question.agent
      and prior_question.id <> question.id and prior_question.role = 'user'
      and prior_question.content = question.content
      and prior_question.created_at between question.created_at - interval '30 seconds'
        and question.created_at + interval '30 seconds'
    join public.messages prior_reply
      on prior_reply.in_reply_to = prior_question.id and prior_reply.owner = msg.owner and prior_reply.role = 'assistant'
    cross join lateral jsonb_array_elements(prior_reply.actions) previous_action
    where question.id = msg.in_reply_to and question.owner = msg.owner
      and previous_action ->> 'tipo' = kind
      and previous_action -> 'argumentos' = action -> 'argumentos'
      and previous_action ->> 'decisao' in ('confirmada', 'ignorada', 'desfeita')
    limit 1;

    if previous_decision is not null then
      action := action || jsonb_build_object('decisao', previous_decision);
    elsif decision = 'ignore' then
      action := action || '{"decisao":"ignorada","feedback":"ignorou"}'::jsonb;
    else
      if jsonb_typeof(arguments) is distinct from 'object' or
        arguments -> 'id' is distinct from action -> 'argumentos' -> 'id' or
        (kind like '%.remover' and destructive_confirmed is distinct from true) then
        raise exception 'Revise os dados e confirme a ação.';
      end if;

      target_id := (arguments ->> 'id')::uuid;
      -- Reutiliza o ID dos cards deixados em processamento antes desta migração.
      generated_id := coalesce((action ->> 'operationId')::uuid, gen_random_uuid());

      if target_id is not null then
        if kind like 'tarefa.%' then
          select * into task_record from public.tasks where id = target_id for update;
          if found then old_row := to_jsonb(task_record); end if;
        else
          event_kind := case when kind like 'agua.%' then 'water.logged' else 'nutrition.meal.logged' end;
          select * into event_record from public.events where id = target_id and type = event_kind for update;
          if found then old_row := to_jsonb(event_record); end if;
        end if;
        if old_row is null then raise exception 'O registro não foi encontrado.'; end if;
        if old_row is distinct from expected then
          raise exception 'O registro mudou. Revise os dados antes de confirmar novamente.';
        end if;
      end if;

      case kind
        when 'tarefa.criar' then
          target_id := generated_id;
          insert into public.tasks (id, label, due_date, due_time, category)
          values (target_id, arguments ->> 'label', (arguments ->> 'due_date')::date,
            (arguments ->> 'due_time')::time, arguments ->> 'category')
          on conflict (id) do nothing;
          audit_kind := 'task.created';
        when 'tarefa.editar' then
          update public.tasks set label = coalesce(arguments ->> 'label', label),
            due_date = coalesce((arguments ->> 'due_date')::date, due_date),
            due_time = case when arguments ? 'due_time' then (arguments ->> 'due_time')::time else due_time end,
            category = coalesce(arguments ->> 'category', category)
          where id = target_id;
        when 'tarefa.concluir' then
          if task_record.done then raise exception 'Esta tarefa já foi concluída.'; end if;
          audit_kind := 'task.completed';
          audit_before := array(select id from public.events
            where type = audit_kind and payload ->> 'taskId' = target_id::text);
          update public.tasks set done = true where id = target_id;
        when 'tarefa.remover' then
          delete from public.tasks where id = target_id;
        when 'agua.registrar', 'agua.ajustar' then
          if jsonb_typeof(arguments -> 'amount') is distinct from 'number' or
            (arguments ->> 'amount') !~ '^(0|[1-9]|10)$' then
            raise exception 'Informe um número inteiro de 0 a 10 copos.';
          end if;
          if kind = 'agua.registrar' then
            if local_day is null then raise exception 'Data do registro inválida.'; end if;
            target_id := generated_id;
            insert into public.events (id, type, payload)
            values (target_id, 'water.logged', jsonb_build_object(
              'amount', arguments -> 'amount', 'source', 'agent-chat', 'day', local_day))
            on conflict (id) do nothing;
          else
            update public.events set payload = payload || jsonb_build_object('amount', arguments -> 'amount') where id = target_id;
          end if;
        when 'refeicao.registrar', 'refeicao.atualizar' then
          if (arguments ->> 'status') is null or
            (arguments ->> 'status') not in ('completed', 'partial', 'substituted', 'skipped') then
            raise exception 'Situação de refeição inválida.';
          end if;
          if kind = 'refeicao.registrar' then
            if meal is null or meal ->> 'mealId' is distinct from (arguments ->> 'mealId') or
              arguments ->> 'mealId' is distinct from action -> 'argumentos' ->> 'mealId' or local_day is null then
              raise exception 'A refeição não está no plano ativo.';
            end if;
            target_id := generated_id;
            insert into public.events (id, type, payload)
            values (target_id, 'nutrition.meal.logged', jsonb_build_object(
              'planId', meal ->> 'planId', 'mealId', meal ->> 'mealId', 'mealName', meal ->> 'mealName',
              'day', local_day, 'status', arguments ->> 'status', 'actual', ''))
            on conflict (id) do nothing;
          else
            update public.events set payload = payload || jsonb_build_object('status', arguments ->> 'status') where id = target_id;
          end if;
        when 'agua.remover', 'refeicao.remover' then
          delete from public.events where id = target_id;
        else
          raise exception 'Tipo de ação indisponível.';
      end case;

      if kind like 'tarefa.%' then
        select to_jsonb(t) into new_row from public.tasks t where id = target_id;
      else
        select to_jsonb(e) into new_row from public.events e where id = target_id;
      end if;
      if old_row is not distinct from new_row then
        raise exception 'O registro já está com os valores informados.';
      end if;

      until_time := clock_timestamp() + interval '10 seconds';
      result_receipt := jsonb_build_object(
        'id', target_id, 'before', old_row, 'after', new_row, 'until', until_time,
        'auditId', (select id from public.events where type = audit_kind and payload ->> 'taskId' = target_id::text
          and id <> all(audit_before) order by created_at desc limit 1)
      );
      action := action || jsonb_build_object(
        'decisao', 'confirmada', 'feedback',
        case when arguments = action -> 'argumentos' then 'aceitou' else 'editou' end,
        'undoHash', md5(result_receipt::text), 'undoUntil', until_time
      );
    end if;
  else
    raise exception 'Decisão inválida.';
  end if;

  msg.actions := jsonb_set(msg.actions, array[action_index::text], action);
  update public.messages set actions = msg.actions where id = message_id;
  return jsonb_build_object('actions', msg.actions, 'undo', result_receipt);
end $$;

revoke all on function public.decide_chat_action(uuid, integer, text, jsonb, jsonb, date, jsonb, boolean, jsonb) from public, anon;
grant execute on function public.decide_chat_action(uuid, integer, text, jsonb, jsonb, date, jsonb, boolean, jsonb) to authenticated;
