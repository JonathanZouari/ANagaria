-- Parts the carpenter manages without a code change. Prices stay in rule_sets, by code.
create table components (
  code varchar(40) primary key,
  kind varchar(20) not null constraint ck_components_kind check (kind in ('handle')),
  name varchar(80) not null,
  shape varchar(20) not null constraint ck_components_shape check (shape in ('bar', 'knob', 'none')), -- what the 3D view can draw
  image_path varchar(200),
  active boolean not null default true,
  sort integer not null default 0
);
alter table components enable row level security;
insert into components (code, kind, name, shape, sort) values
  ('bar', 'handle', 'מוט שחור', 'bar', 1), ('knob', 'handle', 'כפתור פליז', 'knob', 2), ('push', 'handle', 'לחיצה', 'none', 3);

alter table materials add column finish varchar(40) not null default '', add column image_path varchar(200);
alter table catalog_models add column images json;
