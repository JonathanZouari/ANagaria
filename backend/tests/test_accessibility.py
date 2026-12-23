from datetime import datetime, timedelta

API = "/api/v1"
VALID = {"name": "דנה", "email": "dana@example.com", "phone": "", "page": "designer.html",
         "message": "קורא המסך לא מקריא את המחיר"}


def test_customer_can_send_request_without_login(client):
    r = client.post(f"{API}/accessibility/requests", json=VALID)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["id"] > 0
    due, created = datetime.fromisoformat(body["due_at"]), datetime.fromisoformat(body["created_at"])
    assert due - created == timedelta(days=60)


def test_request_needs_a_way_to_reply(client):
    r = client.post(f"{API}/accessibility/requests", json={**VALID, "email": "", "phone": ""})
    assert r.status_code == 422


def test_request_validates_fields(client):
    assert client.post(f"{API}/accessibility/requests", json={**VALID, "message": ""}).status_code == 422
    assert client.post(f"{API}/accessibility/requests", json={**VALID, "email": "not-an-email"}).status_code == 422
    assert client.post(f"{API}/accessibility/requests", json={**VALID, "message": "x" * 2001}).status_code == 422


def test_only_admin_sees_and_handles_requests(client, customer, admin_headers):
    rid = client.post(f"{API}/accessibility/requests", json=VALID).json()["id"]
    assert client.get(f"{API}/admin/accessibility").status_code == 401
    assert client.get(f"{API}/admin/accessibility", headers=customer).status_code == 403
    listed = client.get(f"{API}/admin/accessibility", headers=admin_headers).json()
    mine = next(x for x in listed if x["id"] == rid)
    assert mine["status"] == "open" and mine["message"] == VALID["message"]

    assert client.patch(f"{API}/admin/accessibility/{rid}", json={"status": "handled"}, headers=customer).status_code == 403
    r = client.patch(f"{API}/admin/accessibility/{rid}", json={"status": "handled"}, headers=admin_headers)
    assert r.status_code == 200 and r.json()["status"] == "handled"
    assert client.patch(f"{API}/admin/accessibility/{rid}", json={"status": "bogus"}, headers=admin_headers).status_code == 422
    assert client.patch(f"{API}/admin/accessibility/999999", json={"status": "handled"}, headers=admin_headers).status_code == 404
