-- Accessibility requests table, added when main was merged into feat/supabase (30.12).

CREATE TABLE accessibility_requests (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	email VARCHAR(200) NOT NULL, 
	phone VARCHAR(40) NOT NULL, 
	page VARCHAR(300) NOT NULL, 
	message TEXT NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	due_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

ALTER TABLE accessibility_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON accessibility_requests FROM anon, authenticated;

REVOKE ALL ON SEQUENCE accessibility_requests_id_seq FROM anon, authenticated;
