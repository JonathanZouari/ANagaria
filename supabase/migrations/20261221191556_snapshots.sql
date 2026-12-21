-- Facts that must be kept at the moment they happen. All nullable: null means "not recorded", for rows from before.
alter table quotes
  add column constraints_version integer,
  add column mode varchar(10) constraint ck_quotes_mode check (mode in ('fixed', 'custom')),
  add column is_example boolean;
comment on column quotes.is_example is 'The price was computed from example rules, not from the carpenter''s real price list';

alter table payment_events add column amount integer, add column currency varchar(8);
comment on column payment_events.amount is 'What the provider reported. payments.amount is what was expected';

alter table orders add column contact_name varchar(120), add column contact_phone varchar(40);
comment on column orders.contact_name is 'Copied from the customer at submission';

alter table payments add column paid_at timestamptz;
update payments p set paid_at = e.created_at from payment_events e where e.provider_ref = p.provider_ref and e.result = 'paid';

alter table configurations add column created_at timestamptz;
update configurations c set created_at = v.created_at from configuration_versions v where v.config_id = c.id and v.version = 1;
alter table configurations alter column created_at set default now();
