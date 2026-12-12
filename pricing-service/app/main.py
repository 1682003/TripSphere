from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field, model_validator

app = FastAPI(
    title="TripSphere Pricing Service",
    description="Reservation pricing, seasonal adjustments and cancellation fee calculations.",
    version="1.1.0",
)

CENT = Decimal("0.01")
ZERO = Decimal("0")
HUNDRED = Decimal("100")


def money(value: Decimal) -> Decimal:
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


class SeasonalAdjustment(BaseModel):
    start_date: date
    end_date: date
    percent: Decimal = Field(ge=Decimal("-90"), le=Decimal("500"))

    @model_validator(mode="after")
    def validate_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("Seasonal end_date must not precede start_date.")
        return self


class PricingRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nightly_rate: Decimal = Field(gt=0, le=Decimal("10000000"))
    nights: int = Field(ge=1, le=365)
    rooms: int = Field(ge=1, le=20)
    guests: int = Field(ge=1, le=100)
    currency: Literal["INR", "USD", "EUR"] = "INR"
    discount_percent: Decimal = Field(default=ZERO, ge=0, le=100)
    tax_percent: Decimal = Field(default=Decimal("12"), ge=0, le=100)
    occupancy_surcharge_percent: Decimal = Field(default=ZERO, ge=0, le=100)
    included_guests_per_room: int = Field(default=2, ge=1, le=10)
    additional_guest_fee: Decimal = Field(default=ZERO, ge=0, le=Decimal("1000000"))
    check_in: date | None = None
    seasonal_adjustments: list[SeasonalAdjustment] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def validate_rules(self):
        if self.seasonal_adjustments and self.check_in is None:
            raise ValueError("check_in is required for seasonal adjustments.")

        ordered = sorted(self.seasonal_adjustments, key=lambda item: item.start_date)

        for previous, current in zip(ordered, ordered[1:]):
            if current.start_date <= previous.end_date:
                raise ValueError("Seasonal adjustment date ranges cannot overlap.")

        return self


class PricingResponse(BaseModel):
    currency: str
    nights: int
    rooms: int
    guests: int
    base_amount: Decimal
    seasonal_adjustment: Decimal
    occupancy_surcharge: Decimal
    additional_guest_charge: Decimal
    discount_amount: Decimal
    taxable_amount: Decimal
    taxes: Decimal
    total_amount: Decimal


class CancellationFeeRequest(BaseModel):
    booking_amount: Decimal = Field(gt=0, le=Decimal("1000000000"))
    fee_percent: Decimal = Field(default=ZERO, ge=0, le=100)
    fixed_fee: Decimal = Field(default=ZERO, ge=0, le=Decimal("100000000"))
    currency: Literal["INR", "USD", "EUR"] = "INR"


class CancellationFeeResponse(BaseModel):
    currency: str
    booking_amount: Decimal
    percentage_fee: Decimal
    fixed_fee: Decimal
    total_cancellation_fee: Decimal
    refund_amount: Decimal


@app.get("/health")
def health():
    return {"status": "healthy", "service": "tripsphere-pricing"}


@app.get("/")
def root():
    return {
        "service": "TripSphere Pricing Engine",
        "version": "1.1.0",
        "docs": "/docs",
        "openapi": "/openapi.json",
    }


@app.post("/api/v1/pricing/calculate", response_model=PricingResponse)
def calculate_price(payload: PricingRequest):
    base = money(payload.nightly_rate * payload.nights * payload.rooms)
    seasonal_total = ZERO

    for offset in range(payload.nights):
        current_date = payload.check_in + timedelta(days=offset) if payload.check_in else None
        adjustment_percent = ZERO

        if current_date:
            for adjustment in payload.seasonal_adjustments:
                if adjustment.start_date <= current_date <= adjustment.end_date:
                    adjustment_percent = adjustment.percent
                    break

        seasonal_total += (
            payload.nightly_rate
            * (Decimal("1") + adjustment_percent / HUNDRED)
            * payload.rooms
        )

    seasonal_base = money(seasonal_total)
    seasonal_adjustment = money(seasonal_base - base)

    occupancy_surcharge = money(
        seasonal_base * payload.occupancy_surcharge_percent / HUNDRED
    )

    included_guests = payload.rooms * payload.included_guests_per_room
    additional_guests = max(0, payload.guests - included_guests)

    additional_guest_charge = money(
        Decimal(additional_guests)
        * payload.additional_guest_fee
        * payload.nights
    )

    subtotal = money(seasonal_base + occupancy_surcharge + additional_guest_charge)
    discount = money(subtotal * payload.discount_percent / HUNDRED)
    taxable = money(subtotal - discount)
    taxes = money(taxable * payload.tax_percent / HUNDRED)
    total = money(taxable + taxes)

    return PricingResponse(
        currency=payload.currency,
        nights=payload.nights,
        rooms=payload.rooms,
        guests=payload.guests,
        base_amount=base,
        seasonal_adjustment=seasonal_adjustment,
        occupancy_surcharge=occupancy_surcharge,
        additional_guest_charge=additional_guest_charge,
        discount_amount=discount,
        taxable_amount=taxable,
        taxes=taxes,
        total_amount=total,
    )


@app.post("/api/v1/pricing/cancellation-fee", response_model=CancellationFeeResponse)
def calculate_cancellation_fee(payload: CancellationFeeRequest):
    percentage_fee = money(payload.booking_amount * payload.fee_percent / HUNDRED)
    total_fee = min(payload.booking_amount, money(percentage_fee + payload.fixed_fee))
    refund = money(payload.booking_amount - total_fee)

    return CancellationFeeResponse(
        currency=payload.currency,
        booking_amount=money(payload.booking_amount),
        percentage_fee=percentage_fee,
        fixed_fee=money(payload.fixed_fee),
        total_cancellation_fee=money(total_fee),
        refund_amount=refund,
    )