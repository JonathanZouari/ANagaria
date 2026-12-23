API = "/api/v1/tours/seen"


def test_tours_need_login(client):
    assert client.get(API).status_code == 401
    assert client.post(API, json={"ids": ["designer-1"]}).status_code == 401


def test_marking_a_tour_is_kept_once_and_per_user(client, customer):
    assert client.get(API, headers=customer).json() == {"seen": []}
    r = client.post(API, json={"ids": ["designer-1", "designer-1", "home-1"]}, headers=customer)
    assert r.status_code == 200, r.text
    assert r.json() == {"seen": ["designer-1", "home-1"]}
    # Marking it again (another tab, another device) changes nothing.
    assert client.post(API, json={"ids": ["home-1"]}, headers=customer).json() == {"seen": ["designer-1", "home-1"]}
    assert client.get(API, headers=customer).json() == {"seen": ["designer-1", "home-1"]}


def test_other_users_do_not_see_my_tours(client, customer, admin_headers):
    client.post(API, json={"ids": ["catalog-1"]}, headers=customer)
    assert "catalog-1" not in client.get(API, headers=admin_headers).json()["seen"]


def test_tour_ids_are_validated(client, customer):
    for bad in ["", "Designer", "a b", "<script>", "x" * 41]:
        assert client.post(API, json={"ids": [bad]}, headers=customer).status_code == 422, bad
    assert client.post(API, json={"ids": []}, headers=customer).status_code == 422
    assert client.post(API, json={"ids": [f"t-{i}" for i in range(51)]}, headers=customer).status_code == 422


def test_per_user_cap(client, customer):
    for start in range(0, 200, 50):
        assert client.post(API, json={"ids": [f"t-{i}" for i in range(start, start + 50)]}, headers=customer).status_code == 200
    r = client.post(API, json={"ids": ["one-more"]}, headers=customer)
    assert r.status_code == 422 and r.json()["code"] == "too_many_tours"
    assert client.post(API, json={"ids": ["t-3"]}, headers=customer).status_code == 200  # already stored: not counted again
