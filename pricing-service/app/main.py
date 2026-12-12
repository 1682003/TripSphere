from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, ConfigDict

app = FastAPI(
    title="TripSphere Pricing Service",
    description="Pricing calculations for travel reservations.",
    version="1.0.0",
)

CENT = Decimal("0.01")


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


class PricingRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nightly_rate: Decimal = Field(gt=0, le=Decimal("10000000"))
    nights: int = Field(ge=1, le=365)
    rooms: int = Field(ge=1, le=20)
    guests: int = Field(ge=1, le=100)
    currency: Literal["INR", "USD", "EUR"] = "INR"
    discount_percent: Decimal = Field(default=Decimal("0"), ge=0, le=100)
    tax_percent: Decimal = Field(default=Decimal("12"), ge=0, le=100)
    occupancy_surcharge_percent: Decimal = Field(
        default=Decimal("0"), ge=0, le=100
    )


class PricingResponse(BaseModel):
    currency: str
    nights: int
    rooms: int
    base_amount: Decimal
    occupancy_surcharge: Decimal
    discount_amount: Decimal
    taxable_amount: Decimal
    taxes: Decimal
    total_amount: Decimal


@app.get("/health")
def health():
    return {"status": "healthy", "service": "tripsphere-pricing"}


@app.get("/")
def root():
    return {
        "service": "TripSphere Pricing Engine",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.post("/api/v1/pricing/calculate", response_model=PricingResponse)
def calculate_price(payload: PricingRequest):
    try:
        base = payload.nightly_rate * payload.nights * payload.rooms

        surcharge = money(
            base * payload.occupancy_surcharge_percent / Decimal("100")
        )

        subtotal = money(base + surcharge)

        discount = money(
            subtotal * payload.discount_percent / Decimal("100")
        )

        taxable = money(subtotal - discount)

        taxes = money(
            taxable * payload.tax_percent / Decimal("100")
        )

        total = money(taxable + taxes)

        return PricingResponse(
            currency=payload.currency,
            nights=payload.nights,
            rooms=payload.rooms,
            base_amount=money(base),
            occupancy_surcharge=surcharge,
            discount_amount=discount,
            taxable_amount=taxable,
            taxes=taxes,
            total_amount=total,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail="Unable to calculate the requested price.",
        ) from exc
