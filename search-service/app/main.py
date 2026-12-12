import logging
import math
import os
import re
from datetime import date
from typing import Any, Generator

import psycopg
from fastapi import FastAPI, HTTPException, Query
from psycopg.rows import dict_row
from pydantic import BaseModel


logger = logging.getLogger(__name__)

def execute_named(cursor, sql, parameters):
    """
    Convert internal %(pN)s placeholders into psycopg-compatible %s.
    Repeated parameter references are expanded in their SQL occurrence order.
    Literal ILIKE wildcards are escaped for psycopg parameter parsing.
    """
    names = re.findall(r"%\(p([1-9])\)s", sql)

    positional_sql = re.sub(
        r"%\(p([1-9])\)s",
        "%s",
        sql,
    )

    positional_sql = positional_sql.replace(
        "ILIKE '%'",
        "ILIKE '%%'",
    ).replace(
        "|| '%'",
        "|| '%%'",
    )

    values = tuple(
        parameters[f"p{name}"]
        for name in names
    )

    cursor.execute(positional_sql, values)


app = FastAPI(
    title="TripSphere Search and Recommendation Service",
    description=(
        "Property search, nightly availability aggregation, "
        "recommendation ranking and destination analytics."
    ),
    version="1.0.0",
)


def get_connection():
    database_url = os.getenv("DATABASE_URL")

    if not database_url:
        raise RuntimeError("Search database is not configured.")

    return psycopg.connect(
        database_url,
        row_factory=dict_row,
        connect_timeout=5,
    )


def validate_dates(check_in: date | None, check_out: date | None):
    if (check_in is None) != (check_out is None):
        raise HTTPException(
            status_code=422,
            detail="Both check_in and check_out are required together.",
        )

    if check_in is not None and check_out is not None:
        if check_out <= check_in:
            raise HTTPException(
                status_code=422,
                detail="check_out must be after check_in.",
            )

        if (check_out - check_in).days > 365:
            raise HTTPException(
                status_code=422,
                detail="Stay duration cannot exceed 365 nights.",
            )

        if check_in < date.today():
            raise HTTPException(
                status_code=422,
                detail="check_in cannot be in the past.",
            )


def ranking_score(
    average_rating: float,
    review_count: int,
    price: float | None,
    available: bool | None,
) -> float:
    """
    Explainable recommendation score:
    - Rating: 40 points, normalized to 0â€“5.
    - Review confidence: 20 points, logarithmic normalization.
    - Price: 20 points, lower prices score higher against a fixed reference.
    - Availability: 20 points when dates were requested and available.
    Missing price/availability does not earn those points.
    """
    rating_score = max(0.0, min(5.0, average_rating)) / 5.0 * 40.0

    review_score = (
        min(1.0, math.log1p(max(0, review_count)) / math.log1p(1000))
        * 20.0
    )

    price_score = 0.0
    if price is not None and price > 0:
        price_score = max(0.0, min(20.0, 20.0 * 50000.0 / (50000.0 + price)))

    availability_score = 0.0
    if available is True:
        availability_score = 20.0

    return round(
        rating_score + review_score + price_score + availability_score,
        4,
    )


class SearchRepository:
    def search_properties(
        self,
        city: str | None,
        q: str | None,
        min_rating: float | None,
        guests: int,
        rooms: int,
        check_in: date | None,
        check_out: date | None,
        page: int,
        limit: int,
        sort: str,
    ) -> dict[str, Any]:

        parameters = {
            "p1": city,
            "p2": q,
            "p3": min_rating,
            "p4": guests,
            "p5": rooms,
            "p6": check_in,
            "p7": check_out,
            "p8": page,
            "p9": limit,
        }

        availability_sql = """
            LEFT JOIN LATERAL (
                SELECT
                    MIN(rt.base_price) AS starting_price,
                    BOOL_OR(
                        CASE
                            WHEN %(p6)s::date IS NULL THEN NULL
                            ELSE COALESCE(availability.available, FALSE)
                        END
                    ) AS has_available_rooms,
                    MAX(
                        CASE
                            WHEN %(p6)s::date IS NULL THEN NULL
                            ELSE availability.available_units
                        END
                    ) AS maximum_available_units
                FROM room_types rt
                LEFT JOIN LATERAL (
                    SELECT
                        COUNT(*) = (%(p7)s::date - %(p6)s::date)
                        AND MIN(ri.available_units) >= %(p5)s
                        AS available,
                        MIN(ri.available_units) AS available_units
                    FROM room_inventory ri
                    WHERE ri.room_type_id = rt.id
                      AND ri.inventory_date >= %(p6)s::date
                      AND ri.inventory_date < %(p7)s::date
                ) availability ON TRUE
                WHERE rt.property_id = p.id
                  AND rt.is_active = TRUE
                  AND rt.max_guests >= %(p4)s
                  AND (
                      %(p6)s::date IS NULL
                      OR availability.available = TRUE
                  )
            ) inventory ON TRUE
        """

        where_sql = """
            WHERE p.is_active = TRUE
              AND (%(p1)s::text IS NULL OR LOWER(p.city) = LOWER(%(p1)s))
              AND (
                  %(p2)s::text IS NULL
                  OR p.name ILIKE '%' || %(p2)s || '%'
                  OR p.city ILIKE '%' || %(p2)s || '%'
                  OR p.country ILIKE '%' || %(p2)s || '%'
                  OR p.description ILIKE '%' || %(p2)s || '%'
              )
              AND (%(p3)s::numeric IS NULL OR COALESCE(p.average_rating, 0) >= %(p3)s)
              AND (
                  %(p6)s::date IS NULL
                  OR inventory.has_available_rooms = TRUE
              )
        """

        if sort == "price":
            order_sql = "ORDER BY inventory.starting_price ASC NULLS LAST, p.average_rating DESC"
        elif sort == "reviews":
            order_sql = "ORDER BY p.review_count DESC, p.average_rating DESC"
        elif sort == "rating":
            order_sql = "ORDER BY p.average_rating DESC, p.review_count DESC"
        else:
            order_sql = """
                ORDER BY
                    (
                        COALESCE(p.average_rating, 0) * 8
                        + LEAST(LN(1 + GREATEST(p.review_count, 0)), 6)
                        + CASE WHEN inventory.has_available_rooms THEN 20 ELSE 0 END
                    ) DESC,
                    p.review_count DESC
            """

        count_sql = """
            SELECT COUNT(*) AS total
            FROM properties p
        """ + availability_sql + where_sql

        data_sql = """
            SELECT
                p.id,
                p.name,
                p.slug,
                p.description,
                p.property_type,
                p.city,
                p.country,
                p.address,
                p.latitude,
                p.longitude,
                p.star_rating,
                COALESCE(p.average_rating, 0) AS average_rating,
                COALESCE(p.review_count, 0) AS review_count,
                inventory.starting_price,
                inventory.has_available_rooms,
                inventory.maximum_available_units
            FROM properties p
        """ + availability_sql + where_sql + order_sql + """
            LIMIT %(p9)s OFFSET ((%(p8)s - 1) * %(p9)s)
        """

        with get_connection() as connection:
            with connection.cursor() as cursor:
                execute_named(cursor, count_sql, parameters)
                total = cursor.fetchone()["total"]

                execute_named(cursor, data_sql, parameters)
                rows = cursor.fetchall()

        results = []

        for row in rows:
            item = dict(row)
            item["recommendation_score"] = ranking_score(
                float(item["average_rating"] or 0),
                int(item["review_count"] or 0),
                float(item["starting_price"]) if item["starting_price"] is not None else None,
                item["has_available_rooms"],
            )
            results.append(item)

        return {
            "items": results,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": math.ceil(total / limit) if total else 0,
            },
            "filters": {
                "city": city,
                "query": q,
                "minimum_rating": min_rating,
                "guests": guests,
                "rooms": rooms,
                "check_in": check_in,
                "check_out": check_out,
                "sort": sort,
            },
        }

    def destination_analytics(self, limit: int) -> list[dict[str, Any]]:
        sql = """
            SELECT
                p.city,
                p.country,
                COUNT(DISTINCT p.id)::integer AS property_count,
                ROUND(AVG(p.average_rating), 2) AS average_rating,
                SUM(COALESCE(p.review_count, 0))::bigint AS review_count,
                ROUND(AVG(rt.base_price), 2) AS average_nightly_price,
                MIN(rt.base_price) AS lowest_nightly_price
            FROM properties p
            LEFT JOIN room_types rt
                ON rt.property_id = p.id
               AND rt.is_active = TRUE
            WHERE p.is_active = TRUE
            GROUP BY p.city, p.country
            ORDER BY property_count DESC, average_rating DESC NULLS LAST
            LIMIT %s
        """

        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(sql, (limit,))
                return cursor.fetchall()


repository = SearchRepository()


@app.get("/health")
def health():
    return {"status": "healthy", "service": "tripsphere-search"}


@app.get("/ready")
def readiness():
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()

        return {"status": "ready", "database": "reachable"}

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Search service is not ready.",
        )


@app.get("/")
def root():
    return {
        "service": "TripSphere Search and Recommendation",
        "version": "1.0.0",
        "docs": "/docs",
        "endpoints": [
            "/api/v1/search/properties",
            "/api/v1/recommendations",
            "/api/v1/analytics/destinations",
        ],
    }


@app.get("/api/v1/search/properties")
def search_properties(
    city: str | None = Query(default=None, max_length=100),
    q: str | None = Query(default=None, max_length=120),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    guests: int = Query(default=1, ge=1, le=100),
    rooms: int = Query(default=1, ge=1, le=20),
    check_in: date | None = None,
    check_out: date | None = None,
    page: int = Query(default=1, ge=1, le=100000),
    limit: int = Query(default=10, ge=1, le=50),
    sort: str = Query(default="recommended", pattern="^(recommended|rating|price|reviews)$"),
):
    validate_dates(check_in, check_out)

    if city is not None:
        city = city.strip() or None

    if q is not None:
        q = q.strip() or None

    try:
        return repository.search_properties(
            city=city,
            q=q,
            min_rating=min_rating,
            guests=guests,
            rooms=rooms,
            check_in=check_in,
            check_out=check_out,
            page=page,
            limit=limit,
            sort=sort,
        )

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Property search is temporarily unavailable.",
        )


@app.get("/api/v1/recommendations")
def recommendations(
    city: str | None = Query(default=None, max_length=100),
    guests: int = Query(default=1, ge=1, le=100),
    rooms: int = Query(default=1, ge=1, le=20),
    check_in: date | None = None,
    check_out: date | None = None,
    limit: int = Query(default=10, ge=1, le=50),
):
    validate_dates(check_in, check_out)

    try:
        result = repository.search_properties(
            city=city,
            q=None,
            min_rating=None,
            guests=guests,
            rooms=rooms,
            check_in=check_in,
            check_out=check_out,
            page=1,
            limit=50,
            sort="recommended",
        )

        items = result["items"]
        items.sort(
            key=lambda item: item["recommendation_score"],
            reverse=True,
        )

        return {
            "items": items[:limit],
            "ranking": {
                "rating_weight": 40,
                "review_confidence_weight": 20,
                "price_weight": 20,
                "availability_weight": 20,
                "method": "deterministic weighted score",
            },
            "count": min(limit, len(items)),
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Recommendations are temporarily unavailable.",
        )


@app.get("/api/v1/analytics/destinations")
def destination_analytics(
    limit: int = Query(default=20, ge=1, le=100),
):
    try:
        destinations = repository.destination_analytics(limit)

        return {
            "items": destinations,
            "count": len(destinations),
            "source": "PostgreSQL property and room inventory records",
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Destination analytics are temporarily unavailable.",
        )
