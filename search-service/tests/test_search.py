from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app, ranking_score, validate_dates


client = TestClient(app)


class FakeRepository:
    def search_properties(self, **kwargs):
        return {
            "items": [
                {
                    "id": "property-1",
                    "name": "Central Hotel",
                    "city": kwargs["city"] or "Indore",
                    "average_rating": 4.8,
                    "review_count": 250,
                    "starting_price": 2500.0,
                    "has_available_rooms": True,
                    "recommendation_score": 0,
                },
                {
                    "id": "property-2",
                    "name": "Budget Stay",
                    "city": kwargs["city"] or "Indore",
                    "average_rating": 4.0,
                    "review_count": 30,
                    "starting_price": 1500.0,
                    "has_available_rooms": True,
                    "recommendation_score": 0,
                },
            ],
            "pagination": {
                "page": kwargs["page"],
                "limit": kwargs["limit"],
                "total": 2,
                "pages": 1,
            },
            "filters": {"city": kwargs["city"]},
        }

    def destination_analytics(self, limit):
        return [
            {
                "city": "Indore",
                "country": "India",
                "property_count": 5,
                "average_rating": 4.4,
                "review_count": 120,
                "average_nightly_price": 2500,
                "lowest_nightly_price": 1500,
            }
        ][:limit]


@pytest.fixture(autouse=True)
def fake_repository(monkeypatch):
    monkeypatch.setattr("app.main.repository", FakeRepository())


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_root_metadata():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["version"] == "1.0.0"


def test_property_search_success():
    response = client.get("/api/v1/search/properties?city=Indore")
    assert response.status_code == 200
    assert len(response.json()["items"]) == 2
    assert response.json()["pagination"]["total"] == 2


def test_property_search_pagination():
    response = client.get("/api/v1/search/properties?page=2&limit=5")
    assert response.status_code == 200
    assert response.json()["pagination"]["page"] == 2
    assert response.json()["pagination"]["limit"] == 5


def test_property_search_rating_filter_validation():
    response = client.get("/api/v1/search/properties?min_rating=6")
    assert response.status_code == 422


def test_property_search_page_validation():
    response = client.get("/api/v1/search/properties?page=0")
    assert response.status_code == 422


def test_property_search_limit_validation():
    response = client.get("/api/v1/search/properties?limit=100")
    assert response.status_code == 422


def test_property_search_sort_validation():
    response = client.get("/api/v1/search/properties?sort=unknown")
    assert response.status_code == 422


def test_search_date_pair_required():
    future = date.today() + timedelta(days=10)
    response = client.get(
        f"/api/v1/search/properties?check_in={future.isoformat()}"
    )
    assert response.status_code == 422


def test_search_checkout_must_follow_checkin():
    future = date.today() + timedelta(days=10)
    response = client.get(
        f"/api/v1/search/properties"
        f"?check_in={future.isoformat()}&check_out={future.isoformat()}"
    )
    assert response.status_code == 422


def test_search_rejects_past_checkin():
    past = date.today() - timedelta(days=1)
    future = date.today() + timedelta(days=2)
    response = client.get(
        f"/api/v1/search/properties"
        f"?check_in={past.isoformat()}&check_out={future.isoformat()}"
    )
    assert response.status_code == 422


def test_recommendations_success():
    response = client.get("/api/v1/recommendations?city=Indore")
    assert response.status_code == 200
    assert response.json()["count"] == 2
    assert response.json()["ranking"]["rating_weight"] == 40


def test_recommendation_limit_validation():
    response = client.get("/api/v1/recommendations?limit=0")
    assert response.status_code == 422


def test_destination_analytics_success():
    response = client.get("/api/v1/analytics/destinations")
    assert response.status_code == 200
    assert response.json()["items"][0]["city"] == "Indore"


def test_destination_analytics_limit_validation():
    response = client.get("/api/v1/analytics/destinations?limit=101")
    assert response.status_code == 422


def test_ranking_score_is_bounded():
    score = ranking_score(5.0, 100000, 100.0, True)
    assert 0 <= score <= 100


def test_higher_rating_improves_score():
    low = ranking_score(2.0, 100, 2500, True)
    high = ranking_score(4.8, 100, 2500, True)
    assert high > low


def test_review_count_improves_confidence_score():
    low = ranking_score(4.5, 5, 2500, True)
    high = ranking_score(4.5, 500, 2500, True)
    assert high > low


def test_availability_improves_score():
    unavailable = ranking_score(4.5, 100, 2500, False)
    available = ranking_score(4.5, 100, 2500, True)
    assert available > unavailable


def test_price_score_rewards_lower_price():
    expensive = ranking_score(4.5, 100, 20000, True)
    cheaper = ranking_score(4.5, 100, 1000, True)
    assert cheaper > expensive


def test_invalid_date_range_helper():
    future = date.today() + timedelta(days=5)
    with pytest.raises(Exception):
        validate_dates(future, future)


def test_missing_date_pair_helper():
    future = date.today() + timedelta(days=5)
    with pytest.raises(Exception):
        validate_dates(future, None)