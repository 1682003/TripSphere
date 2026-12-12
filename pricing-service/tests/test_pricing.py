from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_basic_price_calculation():
    response = client.post(
        "/api/v1/pricing/calculate",
        json={
            "nightly_rate": "1000.00",
            "nights": 2,
            "rooms": 1,
            "guests": 2,
            "currency": "INR",
            "discount_percent": "0",
            "tax_percent": "10",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["base_amount"] == "2000.00"
    assert body["taxes"] == "200.00"
    assert body["total_amount"] == "2200.00"


def test_discount_and_tax():
    response = client.post(
        "/api/v1/pricing/calculate",
        json={
            "nightly_rate": "1000",
            "nights": 2,
            "rooms": 1,
            "guests": 2,
            "discount_percent": "10",
            "tax_percent": "10",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["discount_amount"] == "200.00"
    assert body["taxes"] == "180.00"
    assert body["total_amount"] == "1980.00"


def test_invalid_nights_rejected():
    response = client.post(
        "/api/v1/pricing/calculate",
        json={
            "nightly_rate": "1000",
            "nights": 0,
            "rooms": 1,
            "guests": 2,
        },
    )
    assert response.status_code == 422


def test_negative_price_rejected():
    response = client.post(
        "/api/v1/pricing/calculate",
        json={
            "nightly_rate": "-100",
            "nights": 2,
            "rooms": 1,
            "guests": 2,
        },
    )
    assert response.status_code == 422
