from decimal import Decimal
from fastapi.testclient import TestClient

from app.main import app, money

client = TestClient(app)


def payload():
    return {
        "nightly_rate": "1000.00",
        "nights": 2,
        "rooms": 1,
        "guests": 2,
        "currency": "INR",
        "discount_percent": "0",
        "tax_percent": "10",
    }


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_root_metadata():
    assert client.get("/").json()["version"] == "1.1.0"


def test_basic_calculation():
    response = client.post("/api/v1/pricing/calculate", json=payload())
    assert response.status_code == 200
    assert response.json()["base_amount"] == "2000.00"
    assert response.json()["taxes"] == "200.00"
    assert response.json()["total_amount"] == "2200.00"


def test_discount_and_tax():
    data = payload()
    data["discount_percent"] = "10"
    result = client.post("/api/v1/pricing/calculate", json=data)
    assert result.status_code == 200
    assert result.json()["discount_amount"] == "200.00"
    assert result.json()["taxes"] == "180.00"
    assert result.json()["total_amount"] == "1980.00"


def test_invalid_nights():
    data = payload()
    data["nights"] = 0
    assert client.post("/api/v1/pricing/calculate", json=data).status_code == 422


def test_negative_rate():
    data = payload()
    data["nightly_rate"] = "-100"
    assert client.post("/api/v1/pricing/calculate", json=data).status_code == 422


def test_occupancy_surcharge():
    data = payload()
    data["occupancy_surcharge_percent"] = "10"
    result = client.post("/api/v1/pricing/calculate", json=data)
    assert result.status_code == 200
    assert result.json()["occupancy_surcharge"] == "200.00"
    assert result.json()["total_amount"] == "2420.00"


def test_additional_guest_charge():
    data = payload()
    data["guests"] = 3
    data["additional_guest_fee"] = "150"
    result = client.post("/api/v1/pricing/calculate", json=data)
    assert result.status_code == 200
    assert result.json()["additional_guest_charge"] == "300.00"
    assert result.json()["total_amount"] == "2530.00"


def test_multiple_rooms_guest_allowance():
    data = payload()
    data["rooms"] = 2
    data["guests"] = 4
    data["additional_guest_fee"] = "200"
    result = client.post("/api/v1/pricing/calculate", json=data)
    assert result.status_code == 200
    assert result.json()["additional_guest_charge"] == "0.00"


def test_seasonal_increase():
    data = payload()
    data["check_in"] = "2026-12-10"
    data["seasonal_adjustments"] = [
        {"start_date": "2026-12-10", "end_date": "2026-12-10", "percent": "20"}
    ]
    result = client.post("/api/v1/pricing/calculate", json=data)
    assert result.status_code == 200
    assert result.json()["seasonal_adjustment"] == "200.00"
    assert result.json()["total_amount"] == "2420.00"


def test_seasonal_decrease():
    data = payload()
    data["check_in"] = "2026-12-10"
    data["seasonal_adjustments"] = [
        {"start_date": "2026-12-10", "end_date": "2026-12-11", "percent": "-10"}
    ]
    result = client.post("/api/v1/pricing/calculate", json=data)
    assert result.status_code == 200
    assert result.json()["seasonal_adjustment"] == "-200.00"


def test_seasonal_requires_check_in():
    data = payload()
    data["seasonal_adjustments"] = [
        {"start_date": "2026-12-10", "end_date": "2026-12-11", "percent": "10"}
    ]
    assert client.post("/api/v1/pricing/calculate", json=data).status_code == 422


def test_overlapping_seasons_rejected():
    data = payload()
    data["check_in"] = "2026-12-10"
    data["seasonal_adjustments"] = [
        {"start_date": "2026-12-10", "end_date": "2026-12-11", "percent": "10"},
        {"start_date": "2026-12-11", "end_date": "2026-12-12", "percent": "20"},
    ]
    assert client.post("/api/v1/pricing/calculate", json=data).status_code == 422


def test_cancellation_fee():
    result = client.post(
        "/api/v1/pricing/cancellation-fee",
        json={"booking_amount": "1000", "fee_percent": "10", "fixed_fee": "25"},
    )
    assert result.status_code == 200
    assert result.json()["total_cancellation_fee"] == "125.00"
    assert result.json()["refund_amount"] == "875.00"


def test_cancellation_fee_capped():
    result = client.post(
        "/api/v1/pricing/cancellation-fee",
        json={"booking_amount": "100", "fee_percent": "100", "fixed_fee": "500"},
    )
    assert result.status_code == 200
    assert result.json()["total_cancellation_fee"] == "100.00"
    assert result.json()["refund_amount"] == "0.00"


def test_invalid_cancellation_amount():
    result = client.post(
        "/api/v1/pricing/cancellation-fee",
        json={"booking_amount": "-1", "fee_percent": "10"},
    )
    assert result.status_code == 422


def test_currency_validation():
    data = payload()
    data["currency"] = "GBP"
    assert client.post("/api/v1/pricing/calculate", json=data).status_code == 422


def test_decimal_rounding():
    assert money(Decimal("1.005")) == Decimal("1.01")


def test_discount_over_100_rejected():
    data = payload()
    data["discount_percent"] = "101"
    assert client.post("/api/v1/pricing/calculate", json=data).status_code == 422