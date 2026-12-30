-- Checks rls.sql against the real synthetic data: every row is one probe, run as an app role, and must say
-- pass = true. Run it in Supabase (SQL editor or MCP) as postgres after rls.sql. Nothing is changed: every
-- write runs in a subtransaction that is rolled back, and the result shows only counts and error codes.
--   'n'           a read: how many rows the role saw
--   'ok:n'        a write that went through, on n rows (then undone)
--   'denied:CODE' refused; 42501 = no privilege or blocked by a policy

-- postgres made the roles, so it may switch into them (SET only, it inherits nothing from them)
grant app_guest, app_customer, app_admin, app_system to postgres with inherit false, set true;

create or replace function pg_temp.probe(r text, uid text, tok text, q text, w boolean default false)
  returns text language plpgsql as $$
declare n bigint;
begin
  begin
    perform set_config('app.user_id', coalesce(uid, ''), true);
    perform set_config('app.guest_token', coalesce(tok, ''), true);
    execute format('set local role %I', r);
    if w then
      execute q;
      get diagnostics n = row_count;
      raise exception 'undo:%', n;
    end if;
    execute q into n;
    reset role;
    return n::text;
  exception when others then
    reset role;
    if sqlerrm like 'undo:%' then return 'ok:' || substr(sqlerrm, 6); end if;
    return 'denied:' || sqlstate;
  end;
end $$;

with k as (
  select
    (select customer_id from synthetic.orders group by 1 order by count(*) desc, 1 limit 1)::text as c,
    (select id from synthetic.users where role = 'admin' order by id limit 1)::text as a,
    (select guest_token from synthetic.configurations where owner_id is null order by id limit 1) as g
), x as (
  select k.*,
    (select email from synthetic.users where id = k.c::bigint) as c_email,
    (select id from synthetic.configurations where owner_id = k.c::bigint and locked order by id limit 1) as c_locked,
    (select id from synthetic.configurations where owner_id = k.c::bigint and not locked order by id limit 1) as c_open,
    (select id from synthetic.configurations where owner_id <> k.c::bigint order by id limit 1) as other_cfg,
    (select id from synthetic.orders where customer_id = k.c::bigint order by id limit 1)::text as c_order,
    (select current_quote_id from synthetic.orders where customer_id = k.c::bigint order by id limit 1)::text as c_quote,
    (select version from synthetic.configurations where owner_id = k.c::bigint and locked order by id limit 1)::text as c_locked_ver,
    (select q.id from synthetic.quotes q join synthetic.configurations cc on cc.id = q.config_id
      where cc.owner_id is distinct from k.c::bigint order by q.id limit 1)::text as other_quote
  from k
), cases(name, got, expected) as (
  select v.name, v.got, v.expected from x, lateral (values
  -- users
  ('customer sees only their own user row', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.users'), '1'),
  ('customer cannot read password_hash', pg_temp.probe('app_customer', c, null, 'select count(password_hash) from synthetic.users'), 'denied:42501'),
  ('admin cannot read password_hash', pg_temp.probe('app_admin', a, null, 'select count(password_hash) from synthetic.users'), 'denied:42501'),
  ('admin sees every user', pg_temp.probe('app_admin', a, null, 'select count(*) from synthetic.users'), (select count(*) from synthetic.users)::text),
  ('customer changes own name', pg_temp.probe('app_customer', c, null, format('update synthetic.users set name = name where id = %s', c), true), 'ok:1'),
  ('customer cannot make self admin', pg_temp.probe('app_customer', c, null, format('update synthetic.users set role = ''admin'' where id = %s', c), true), 'denied:42501'),
  ('customer cannot change email', pg_temp.probe('app_customer', c, null, format('update synthetic.users set email = email where id = %s', c), true), 'denied:42501'),
  ('customer cannot rename another user', pg_temp.probe('app_customer', c, null, format('update synthetic.users set name = name where id = %s', a), true), 'ok:0'),
  ('guest cannot sign up as admin', pg_temp.probe('app_guest', null, null, 'insert into synthetic.users (id, email, name, password_hash, role, created_at) values (999999, ''probe@example.com'', ''p'', ''!'', ''admin'', now())', true), 'denied:42501'),
  ('guest signs up as customer', pg_temp.probe('app_guest', null, null, 'insert into synthetic.users (id, email, name, password_hash, role, created_at) values (999999, ''probe@example.com'', ''p'', ''!'', ''customer'', now())', true), 'ok:1'),
  ('guest cannot list users', pg_temp.probe('app_guest', null, null, 'select count(*) from synthetic.users'), 'denied:42501'),
  ('guest gets one hash to log in', pg_temp.probe('app_guest', null, null, format('select (synthetic.password_hash_for(%L) is not null)::int', c_email)), '1'),
  ('customer cannot call password_hash_for', pg_temp.probe('app_customer', c, null, format('select (synthetic.password_hash_for(%L) is not null)::int', c_email)), 'denied:42501'),
  -- catalog and rules
  ('guest sees only active materials', pg_temp.probe('app_guest', null, null, 'select count(*) from synthetic.materials'), (select count(*) from synthetic.materials where active)::text),
  ('customer sees only active models', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.catalog_models'), (select count(*) from synthetic.catalog_models where active)::text),
  ('customer cannot edit materials', pg_temp.probe('app_customer', c, null, 'update synthetic.materials set sort = sort', true), 'denied:42501'),
  ('admin edits materials', pg_temp.probe('app_admin', a, null, 'update synthetic.materials set sort = sort', true), 'ok:' || (select count(*) from synthetic.materials)),
  ('guest reads rule_sets', pg_temp.probe('app_guest', null, null, 'select count(*) from synthetic.rule_sets'), (select count(*) from synthetic.rule_sets)::text),
  ('admin cannot rewrite a rule_set', pg_temp.probe('app_admin', a, null, 'update synthetic.rule_sets set data = data', true), 'denied:42501'),
  ('admin cannot delete a rule_set', pg_temp.probe('app_admin', a, null, 'delete from synthetic.rule_sets', true), 'denied:42501'),
  -- designs
  ('customer sees only own designs', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.configurations'), (select count(*) from synthetic.configurations where owner_id = c::bigint)::text),
  ('guest sees only the token''s designs', pg_temp.probe('app_guest', null, g, 'select count(*) from synthetic.configurations'), (select count(*) from synthetic.configurations where owner_id is null and guest_token = g)::text),
  ('guest without a token sees nothing', pg_temp.probe('app_guest', null, null, 'select count(*) from synthetic.configurations'), '0'),
  ('customer cannot change another''s design', pg_temp.probe('app_customer', c, null, format('update synthetic.configurations set saved = saved where id = %L', other_cfg), true), 'ok:0'),
  ('customer changes own open design', pg_temp.probe('app_customer', c, null, format('update synthetic.configurations set saved = saved where id = %L', c_open), true), case when (select c_open) is null then 'ok:0' else 'ok:1' end),
  ('customer cannot change a locked design', pg_temp.probe('app_customer', c, null, format('update synthetic.configurations set saved = saved where id = %L', c_locked), true), 'ok:0'),
  ('admin changes a locked design', pg_temp.probe('app_admin', a, null, format('update synthetic.configurations set saved = saved where id = %L', c_locked), true), 'ok:1'),
  ('customer cannot give a design away', pg_temp.probe('app_customer', c, null, format('update synthetic.configurations set owner_id = %s where id = %L', a, c_open), true), 'denied:42501'),
  ('customer cannot delete a design', pg_temp.probe('app_customer', c, null, format('delete from synthetic.configurations where id = %L', c_open), true), 'denied:42501'),
  ('customer sees own design history', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.configuration_versions'), (select count(*) from synthetic.configuration_versions v join synthetic.configurations cc on cc.id = v.config_id where cc.owner_id = c::bigint)::text),
  ('customer cannot rewrite history', pg_temp.probe('app_customer', c, null, 'update synthetic.configuration_versions set data = data', true), 'denied:42501'),
  ('customer sees own Noa chats', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.conversations'), (select count(*) from synthetic.conversations v join synthetic.configurations cc on cc.id = v.config_id where cc.owner_id = c::bigint)::text),
  ('admin sees chats of ordered designs only', pg_temp.probe('app_admin', a, null, 'select count(*) from synthetic.conversations'), (select count(*) from synthetic.conversations v where exists (select 1 from synthetic.orders o where o.config_id = v.config_id))::text),
  -- orders, quotes, payments
  ('customer sees only own orders', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.orders'), (select count(*) from synthetic.orders where customer_id = c::bigint)::text),
  ('customer cannot read carpenter_note', pg_temp.probe('app_customer', c, null, 'select count(carpenter_note) from synthetic.orders'), 'denied:42501'),
  ('customer cannot change order status', pg_temp.probe('app_customer', c, null, 'update synthetic.orders set status = ''PAID''', true), 'denied:42501'),
  ('customer cannot place a paid order', pg_temp.probe('app_customer', c, null, format('insert into synthetic.orders (id, customer_id, config_id, submitted_version, current_version, current_quote_id, status, created_at, updated_at) values (999999, %s, %L, 1, 1, %s, ''PAID'', now(), now())', c, c_open, c_quote), true), 'denied:42501'),
  ('customer cannot order another''s design', pg_temp.probe('app_customer', c, null, format('insert into synthetic.orders (id, customer_id, config_id, submitted_version, current_version, current_quote_id, status, created_at, updated_at) values (999999, %s, %L, 1, 1, %s, ''SUBMITTED'', now(), now())', c, other_cfg, c_quote), true), 'denied:42501'),
  ('customer cannot order with another design''s quote', pg_temp.probe('app_customer', c, null, format('insert into synthetic.orders (id, customer_id, config_id, submitted_version, current_version, current_quote_id, status, created_at, updated_at) values (999999, %s, %L, %s, %s, %s, ''SUBMITTED'', now(), now())', c, c_locked, c_locked_ver, c_locked_ver, other_quote), true), 'denied:42501'),
  ('customer cannot order a design that is not locked', pg_temp.probe('app_customer', c, null, format('insert into synthetic.orders (id, customer_id, config_id, submitted_version, current_version, current_quote_id, status, created_at, updated_at) values (999999, %s, %L, 1, 1, %s, ''SUBMITTED'', now(), now())', c, c_open, c_quote), true), 'denied:42501'),
  ('customer cannot accept a quote that is not the order''s', pg_temp.probe('app_customer', c, null, format('insert into synthetic.customer_acceptances (id, order_id, config_version, quote_id, user_id, created_at) values (999999, %s, 1, %s, %s, now())', c_order, other_quote, c), true), 'denied:42501'),
  ('customer cannot write a version as the admin', pg_temp.probe('app_customer', c, null, format('insert into synthetic.configuration_versions (id, config_id, version, data, author_id, source, created_at) values (999999, %L, 999, ''{}'', %s, ''admin'', now())', c_open, a), true), 'denied:42501'),
  ('customer adds a version in own name', pg_temp.probe('app_customer', c, null, format('insert into synthetic.configuration_versions (id, config_id, version, data, author_id, source, created_at) values (999999, %L, 999, ''{}'', %s, ''manual'', now())', c_open, c), true), 'ok:1'),
  ('customer cannot change a design''s id or token', pg_temp.probe('app_customer', c, null, format('update synthetic.configurations set guest_token = ''x'' where id = %L', c_open), true), 'denied:42501'),
  ('customer sees quotes of own designs', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.quotes'), (select count(*) from synthetic.quotes q join synthetic.configurations cc on cc.id = q.config_id where cc.owner_id = c::bigint)::text),
  ('customer cannot write a quote', pg_temp.probe('app_customer', c, null, 'insert into synthetic.quotes (id, config_id, config_version, pricing_version, lines, total, currency, created_at) select 999999, config_id, config_version, pricing_version, lines, total, currency, now() from synthetic.quotes limit 1', true), 'denied:42501'),
  ('server cannot write a quote of 0', pg_temp.probe('app_system', null, null, 'insert into synthetic.quotes (id, config_id, config_version, pricing_version, lines, total, currency, created_at) select 999999, config_id, config_version, pricing_version, lines, 0, currency, now() from synthetic.quotes limit 1', true), 'denied:42501'),
  ('server writes a priced quote', pg_temp.probe('app_system', null, null, 'insert into synthetic.quotes (id, config_id, config_version, pricing_version, lines, total, currency, created_at) select 999999, config_id, config_version, pricing_version, lines, total, currency, now() from synthetic.quotes limit 1', true), 'ok:1'),
  ('customer sees payments of own orders', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.payments'), (select count(*) from synthetic.payments p join synthetic.orders o on o.id = p.order_id where o.customer_id = c::bigint)::text),
  ('customer cannot read payment_events', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.payment_events'), 'denied:42501'),
  ('admin reads payment_events', pg_temp.probe('app_admin', a, null, 'select count(*) from synthetic.payment_events'), (select count(*) from synthetic.payment_events)::text),
  ('customer reads review of own order', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.professional_reviews'), (select count(*) from synthetic.professional_reviews r join synthetic.orders o on o.id = r.order_id where o.customer_id = c::bigint)::text),
  ('customer sees own acceptances', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.customer_acceptances'), (select count(*) from synthetic.customer_acceptances where user_id = c::bigint)::text),
  ('admin cannot edit an acceptance', pg_temp.probe('app_admin', a, null, 'update synthetic.customer_acceptances set created_at = created_at', true), 'denied:42501'),
  ('customer cannot accept for someone else', pg_temp.probe('app_customer', c, null, format('insert into synthetic.customer_acceptances (id, order_id, config_version, quote_id, user_id, created_at) values (999999, %s, 1, %s, %s, now())', c_order, c_quote, a), true), 'denied:42501'),
  -- audit log and accessibility
  ('customer cannot read the audit log', pg_temp.probe('app_customer', c, null, 'select count(*) from synthetic.audit_events'), 'denied:42501'),
  ('customer cannot log in another''s name', pg_temp.probe('app_customer', c, null, format('insert into synthetic.audit_events (id, actor_id, action, resource, created_at) values (999999, %s, ''probe'', ''probe'', now())', a), true), 'denied:42501'),
  ('customer logs in own name', pg_temp.probe('app_customer', c, null, format('insert into synthetic.audit_events (id, actor_id, action, resource, created_at) values (999999, %s, ''probe'', ''probe'', now())', c), true), 'ok:1'),
  ('admin cannot edit the audit log', pg_temp.probe('app_admin', a, null, 'update synthetic.audit_events set action = action', true), 'denied:42501'),
  ('admin cannot delete the audit log', pg_temp.probe('app_admin', a, null, 'delete from synthetic.audit_events', true), 'denied:42501'),
  ('guest sends an accessibility request', pg_temp.probe('app_guest', null, null, 'insert into synthetic.accessibility_requests (id, name, message, created_at, due_at) values (999999, ''p'', ''p'', now(), now())', true), 'ok:1'),
  ('guest cannot read accessibility requests', pg_temp.probe('app_guest', null, null, 'select count(*) from synthetic.accessibility_requests'), 'denied:42501'),
  ('admin reads accessibility requests', pg_temp.probe('app_admin', a, null, 'select count(*) from synthetic.accessibility_requests'), (select count(*) from synthetic.accessibility_requests)::text),
  -- deleting and the API roles
  ('admin cannot delete an order', pg_temp.probe('app_admin', a, null, 'delete from synthetic.orders', true), 'denied:42501'),
  ('anon cannot reach the schema', pg_temp.probe('anon', null, null, 'select count(*) from synthetic.materials'), 'denied:42501'),
  ('authenticated cannot reach the schema', pg_temp.probe('authenticated', null, null, 'select count(*) from synthetic.materials'), 'denied:42501')
  ) as v(name, got, expected)
)
select name, got, expected, got = expected as pass from cases
order by pass, name;
