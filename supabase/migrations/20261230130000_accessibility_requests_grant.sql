-- The backend role (nagaria_app) needs its own grant on the accessibility table, like every table.
GRANT SELECT, INSERT, UPDATE ON accessibility_requests TO nagaria_app;
GRANT USAGE ON SEQUENCE accessibility_requests_id_seq TO nagaria_app;
