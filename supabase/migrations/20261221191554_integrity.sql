-- Guarantees that used to live only in application code. Nothing is deleted or repaired here:
-- if existing data breaks a rule, the migration stops and the whole file is rolled back.
do $$
declare bad text;
begin
  select string_agg(format('%s: orders %s', config_id, ids), '; ') into bad
    from (select config_id, string_agg(id::text, ', ' order by id) ids from orders group by config_id having count(*) > 1) d;
  if bad is not null then raise exception 'More than one order for the same design: %', bad; end if;

  select string_agg(format('order %s: payments %s', order_id, ids), '; ') into bad
    from (select order_id, string_agg(id::text, ', ' order by id) ids from payments where status = 'pending'
          group by order_id having count(*) > 1) d;
  if bad is not null then raise exception 'More than one open payment link for the same order: %', bad; end if;
end $$;

-- A quote belongs to a design version that exists.
alter table quotes
  add constraint fk_quotes_version foreign key (config_id, config_version) references configuration_versions (config_id, version),
  add constraint uq_quotes_id_version unique (id, config_version),
  add constraint uq_quotes_id_config_version unique (id, config_id, config_version);

-- One order per design. Its current quote is for exactly its current design version.
alter table orders
  add constraint uq_orders_config unique (config_id),
  add constraint fk_orders_submitted foreign key (config_id, submitted_version) references configuration_versions (config_id, version),
  add constraint fk_orders_current foreign key (config_id, current_version) references configuration_versions (config_id, version),
  add constraint fk_orders_quote foreign key (current_quote_id, config_id, current_version) references quotes (id, config_id, config_version),
  add constraint ck_orders_status check (status in ('SUBMITTED', 'REVISION_PENDING_CUSTOMER', 'PAYMENT_PENDING', 'PAID', 'HANDED_OFF'));

-- Review, acceptance and payment name a quote and the version that quote was made for.
alter table professional_reviews
  add constraint fk_reviews_quote foreign key (quote_id, config_version) references quotes (id, config_version),
  add constraint ck_reviews_outcome check (outcome in ('approved', 'revised'));
alter table customer_acceptances
  add constraint fk_acceptances_quote foreign key (quote_id, config_version) references quotes (id, config_version);
alter table payments
  add constraint fk_payments_quote foreign key (quote_id, config_version) references quotes (id, config_version),
  add constraint ck_payments_status check (status in ('pending', 'paid', 'failed', 'superseded'));
create unique index uq_payments_pending on payments (order_id) where status = 'pending';

alter table users add constraint ck_users_role check (role in ('customer', 'admin'));
alter table accessibility_requests add constraint ck_a11y_status check (status in ('open', 'handled'));

-- Indexes for foreign keys that had none.
create index ix_configurations_model_id on configurations (model_id);
create index ix_configuration_versions_author_id on configuration_versions (author_id);
create index ix_rule_sets_author_id on rule_sets (author_id);
create index ix_quotes_config_version on quotes (config_id, config_version);
create index ix_orders_submitted on orders (config_id, submitted_version);
create index ix_orders_current on orders (config_id, current_version);
create index ix_orders_quote on orders (current_quote_id, config_id, current_version);
create index ix_professional_reviews_quote on professional_reviews (quote_id, config_version);
create index ix_professional_reviews_reviewer_id on professional_reviews (reviewer_id);
create index ix_customer_acceptances_quote on customer_acceptances (quote_id, config_version);
create index ix_customer_acceptances_user_id on customer_acceptances (user_id);
create index ix_payments_quote on payments (quote_id, config_version);
