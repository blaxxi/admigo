from enum import Enum

import strawberry


@strawberry.enum
class RegionKind(Enum):
    COUNTRY = "country"
    REGION = "region"
    DEPOT = "depot"


@strawberry.enum
class VehicleStatus(Enum):
    AVAILABLE = "available"
    ON_ROUTE = "on_route"
    MAINTENANCE = "maintenance"
    OFFLINE = "offline"


@strawberry.enum
class TripStatus(Enum):
    PLANNED = "planned"
    DISPATCHED = "dispatched"
    IN_TRANSIT = "in_transit"
    DELIVERED = "delivered"
    DELAYED = "delayed"
    CANCELLED = "cancelled"


@strawberry.enum
class Severity(Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


@strawberry.enum
class Direction(Enum):
    ASC = "asc"
    DESC = "desc"


@strawberry.enum
class ErrorCode(Enum):
    FORBIDDEN = "forbidden"
    NOT_FOUND = "not_found"
    VALIDATION = "validation"
    CONFLICT = "conflict"
    INVALID_TRANSITION = "invalid_transition"
