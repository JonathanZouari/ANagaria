-- Tables generated from backend/app/db.py; tests/test_supabase.py checks that they stay in sync.

CREATE TABLE audit_events (
	id SERIAL NOT NULL,
	actor_id INTEGER,
	action VARCHAR(60) NOT NULL,
	resource VARCHAR(80) NOT NULL,
	meta JSON NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id)
);

CREATE TABLE catalog_models (
	id SERIAL NOT NULL,
	category VARCHAR(20) NOT NULL,
	title VARCHAR(120) NOT NULL,
	description TEXT NOT NULL,
	template JSON NOT NULL,
	fixed_price INTEGER,
	active BOOLEAN NOT NULL,
	sort INTEGER NOT NULL,
	PRIMARY KEY (id)
);

CREATE TABLE materials (
	code VARCHAR(40) NOT NULL,
	name VARCHAR(80) NOT NULL,
	color VARCHAR(20) NOT NULL,
	edge VARCHAR(20) NOT NULL,
	active BOOLEAN NOT NULL,
	sort INTEGER NOT NULL,
	PRIMARY KEY (code)
);

CREATE TABLE payment_events (
	id SERIAL NOT NULL,
	event_id VARCHAR(120) NOT NULL,
	provider_ref VARCHAR(80) NOT NULL,
	status VARCHAR(20) NOT NULL,
	result VARCHAR(40) NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (event_id)
);

CREATE TABLE users (
	id SERIAL NOT NULL,
	email VARCHAR(200) NOT NULL,
	name VARCHAR(120) NOT NULL,
	phone VARCHAR(40) NOT NULL,
	password_hash VARCHAR(300) NOT NULL,
	role VARCHAR(20) NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE TABLE configurations (
	id VARCHAR(40) NOT NULL,
	owner_id INTEGER,
	guest_token VARCHAR(80),
	model_id INTEGER,
	version INTEGER NOT NULL,
	data JSON NOT NULL,
	saved BOOLEAN NOT NULL,
	locked BOOLEAN NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(owner_id) REFERENCES users (id),
	FOREIGN KEY(model_id) REFERENCES catalog_models (id)
);

CREATE INDEX ix_configurations_owner_id ON configurations (owner_id);

CREATE TABLE rule_sets (
	id SERIAL NOT NULL,
	kind VARCHAR(20) NOT NULL,
	version INTEGER NOT NULL,
	data JSON NOT NULL,
	author_id INTEGER,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (kind, version),
	FOREIGN KEY(author_id) REFERENCES users (id)
);

CREATE INDEX ix_rule_sets_kind ON rule_sets (kind);

CREATE TABLE configuration_versions (
	id SERIAL NOT NULL,
	config_id VARCHAR(40) NOT NULL,
	version INTEGER NOT NULL,
	data JSON NOT NULL,
	author_id INTEGER,
	source VARCHAR(20) NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (config_id, version),
	FOREIGN KEY(config_id) REFERENCES configurations (id),
	FOREIGN KEY(author_id) REFERENCES users (id)
);

CREATE INDEX ix_configuration_versions_config_id ON configuration_versions (config_id);

CREATE TABLE conversations (
	id VARCHAR(40) NOT NULL,
	config_id VARCHAR(40) NOT NULL,
	messages JSON NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(config_id) REFERENCES configurations (id)
);

CREATE INDEX ix_conversations_config_id ON conversations (config_id);

CREATE TABLE quotes (
	id SERIAL NOT NULL,
	config_id VARCHAR(40) NOT NULL,
	config_version INTEGER NOT NULL,
	pricing_version INTEGER NOT NULL,
	lines JSON NOT NULL,
	total INTEGER NOT NULL,
	currency VARCHAR(8) NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(config_id) REFERENCES configurations (id)
);

CREATE INDEX ix_quotes_config_id ON quotes (config_id);

CREATE TABLE orders (
	id SERIAL NOT NULL,
	customer_id INTEGER NOT NULL,
	config_id VARCHAR(40) NOT NULL,
	submitted_version INTEGER NOT NULL,
	current_version INTEGER NOT NULL,
	current_quote_id INTEGER NOT NULL,
	status VARCHAR(40) NOT NULL,
	carpenter_note TEXT NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(customer_id) REFERENCES users (id),
	FOREIGN KEY(config_id) REFERENCES configurations (id),
	FOREIGN KEY(current_quote_id) REFERENCES quotes (id)
);

CREATE INDEX ix_orders_customer_id ON orders (customer_id);

CREATE INDEX ix_orders_status ON orders (status);

CREATE TABLE customer_acceptances (
	id SERIAL NOT NULL,
	order_id INTEGER NOT NULL,
	config_version INTEGER NOT NULL,
	quote_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(order_id) REFERENCES orders (id),
	FOREIGN KEY(quote_id) REFERENCES quotes (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_customer_acceptances_order_id ON customer_acceptances (order_id);

CREATE TABLE payments (
	id SERIAL NOT NULL,
	order_id INTEGER NOT NULL,
	quote_id INTEGER NOT NULL,
	config_version INTEGER NOT NULL,
	amount INTEGER NOT NULL,
	currency VARCHAR(8) NOT NULL,
	provider_ref VARCHAR(80) NOT NULL,
	url VARCHAR(400) NOT NULL,
	status VARCHAR(20) NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(order_id) REFERENCES orders (id),
	FOREIGN KEY(quote_id) REFERENCES quotes (id),
	UNIQUE (provider_ref)
);

CREATE INDEX ix_payments_order_id ON payments (order_id);

CREATE TABLE professional_reviews (
	id SERIAL NOT NULL,
	order_id INTEGER NOT NULL,
	config_version INTEGER NOT NULL,
	quote_id INTEGER NOT NULL,
	reviewer_id INTEGER NOT NULL,
	outcome VARCHAR(20) NOT NULL,
	notes TEXT NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(order_id) REFERENCES orders (id),
	FOREIGN KEY(quote_id) REFERENCES quotes (id),
	FOREIGN KEY(reviewer_id) REFERENCES users (id)
);

CREATE INDEX ix_professional_reviews_order_id ON professional_reviews (order_id);

-- Only the backend reads these tables, as nagaria_app. RLS without policies, and no grants,
-- keep the public Data API (anon / authenticated keys) out.
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE configuration_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE professional_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- The backend's own role: it can read and write rows, but not delete them or change tables.
-- Login and password are set outside the migration (see README). New tables need their own GRANT.
CREATE ROLE nagaria_app NOLOGIN BYPASSRLS;
GRANT USAGE ON SCHEMA public TO nagaria_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO nagaria_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO nagaria_app;

-- Private bucket for the carpenter's PDFs. No storage policies: only the backend's secret key can use it.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('carpenter-pdfs', 'carpenter-pdfs', false, 5242880, ARRAY['application/pdf']);
