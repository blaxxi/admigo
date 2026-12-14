import argparse
import os
from bisect import bisect_left, insort
from collections.abc import Iterable, Iterator
from datetime import UTC, datetime, timedelta
from random import Random
from typing import Any

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

NOW = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
BASE_TIME = NOW.replace(hour=0)
PLANNED_HORIZON_HOURS = 45 * 24
WEEKEND_KEEP = 0.4
YARD_SPREAD = 0.03
LATE_DELIVERY = timedelta(hours=3)
DELIVERY_MARGIN = timedelta(minutes=30)
DELIVERY_SPREAD_MINUTES = 18 * 60
DRIVER_REST = timedelta(hours=10)
VEHICLE_TURNAROUND = timedelta(hours=1)
DEPARTURE_HOURS = [
    (4, 3),
    (5, 6),
    (6, 9),
    (7, 9),
    (8, 8),
    (9, 6),
    (10, 5),
    (11, 4),
    (12, 3),
    (13, 4),
    (14, 5),
    (15, 4),
    (16, 3),
    (18, 2),
    (20, 2),
    (22, 1),
]
DEPARTURE_MINUTES = [0, 0, 10, 15, 20, 30, 30, 40, 45, 50]
DISPATCH_LEAD_MINUTES = (20, 240)
RETRY_HOURS = [0, 1, 2, 3, 5, 8, 12]
ON_TIME_MINUTES = (0, 12)
DELAYED_MINUTES = (40, 210)
INCIDENTS = [
    ("traffic", "Congestion near {place}"),
    ("breakdown", "Vehicle stopped with an engine fault outside {place}"),
    ("delay", "Loading ran late at {place}"),
    ("weather", "Heavy rain slowed the route near {place}"),
    ("accident", "Minor collision reported near {place}"),
]
DEPOTS = [
    ("Lisbon", 38.7223, -9.1393),
    ("Porto", 41.1579, -8.6291),
    ("Madrid", 40.4168, -3.7038),
    ("Barcelona", 41.3874, 2.1686),
    ("Paris", 48.8566, 2.3522),
    ("Lyon", 45.764, 4.8357),
    ("Berlin", 52.52, 13.405),
    ("Munich", 48.1351, 11.582),
]
PEOPLE = {
    "Portugal": (
        "+351",
        ("91", "92", "93", "96"),
        7,
        (
            "Tiago",
            "Inês",
            "João",
            "Mariana",
            "Rui",
            "Beatriz",
            "Nuno",
            "Catarina",
            "André",
            "Rita",
            "Hélder",
            "Sara",
            "Diogo",
            "Filipa",
            "Bruno",
            "Joana",
            "Amadou",
            "Larissa",
            "Ivan",
            "Thiago",
        ),
        (
            "Silva",
            "Ferreira",
            "Gonçalves",
            "Rodrigues",
            "Martins",
            "Sousa",
            "Carvalho",
            "Pinto",
            "Ribeiro",
            "Lopes",
            "Teixeira",
            "Moreira",
            "Correia",
            "Mendes",
            "Nunes",
            "Baldé",
            "Tavares",
            "Monteiro",
        ),
    ),
    "Spain": (
        "+34",
        ("6", "7"),
        8,
        (
            "Pablo",
            "Lucía",
            "Javier",
            "Carmen",
            "Alejandro",
            "Elena",
            "Sergio",
            "Marta",
            "Raúl",
            "Nerea",
            "Álvaro",
            "Irene",
            "Mohamed",
            "Andrea",
            "Iker",
            "Paula",
            "Rubén",
            "Yolanda",
            "Oumar",
            "Nadia",
        ),
        (
            "García",
            "Fernández",
            "López",
            "Martínez",
            "Sánchez",
            "Romero",
            "Navarro",
            "Torres",
            "Domínguez",
            "Gil",
            "Vázquez",
            "Serrano",
            "Ortega",
            "Delgado",
            "Castro",
            "Iglesias",
            "El Amrani",
            "Morales",
        ),
    ),
    "France": (
        "+33",
        ("6", "7"),
        8,
        (
            "Camille",
            "Louis",
            "Léa",
            "Hugo",
            "Chloé",
            "Mathis",
            "Manon",
            "Théo",
            "Inès",
            "Julien",
            "Sarah",
            "Nicolas",
            "Yanis",
            "Pauline",
            "Karim",
            "Émilie",
            "Bastien",
            "Aïcha",
            "Romain",
            "Clément",
        ),
        (
            "Bernard",
            "Moreau",
            "Dubois",
            "Laurent",
            "Lefèvre",
            "Girard",
            "Roux",
            "Fontaine",
            "Mercier",
            "Chevalier",
            "Benali",
            "Garnier",
            "Faure",
            "Rousseau",
            "Blanc",
            "Guérin",
            "Diallo",
            "Perrin",
        ),
    ),
    "Germany": (
        "+49",
        ("151", "160", "170", "171", "176"),
        8,
        (
            "Felix",
            "Lena",
            "Jonas",
            "Hannah",
            "Lukas",
            "Marie",
            "Tobias",
            "Anna",
            "Florian",
            "Laura",
            "Emre",
            "Katharina",
            "Stefan",
            "Mia",
            "Dennis",
            "Aylin",
            "Niklas",
            "Svenja",
            "Piotr",
            "Jana",
        ),
        (
            "Müller",
            "Schmidt",
            "Schneider",
            "Fischer",
            "Weber",
            "Wagner",
            "Becker",
            "Hoffmann",
            "Schulz",
            "Koch",
            "Richter",
            "Klein",
            "Wolf",
            "Neumann",
            "Yılmaz",
            "Krause",
            "Kowalski",
            "Hartmann",
        ),
    ),
}
DEPOT_COUNTRIES = [
    "Portugal",
    "Portugal",
    "Spain",
    "Spain",
    "France",
    "France",
    "Germany",
    "Germany",
]
LICENSES = [
    (["B", "C"], 4),
    (["B", "C", "CE"], 5),
    (["B", "C1"], 2),
    (["B", "C", "CE", "D"], 1),
]
CERTIFICATES = [("Driver CPC", 0.92), ("ADR", 0.45), ("Digital tachograph", 0.7)]
VEHICLES = [
    ("van", 5, (1100.0, 1250.0, 1400.0), (20_000, 240_000)),
    ("rigid", 3, (7_500.0, 12_000.0, 18_000.0), (60_000, 520_000)),
    ("articulated", 2, (24_000.0, 26_000.0), (120_000, 980_000)),
]
MAINTENANCE = [
    ("inspection", "Annual roadworthiness inspection", (120, 320)),
    ("oil_change", "Engine oil and filter change", (180, 420)),
    ("tires", "Replaced worn tires on the drive axle", (650, 2_400)),
    ("brakes", "Brake pads and discs replaced", (380, 1_450)),
    ("repair", "Fixed a coolant leak found on the last trip", (240, 3_800)),
    ("tachograph", "Two-year tachograph calibration", (90, 160)),
]
ROUTE_KM = [313.0, 561.0, 621.0, 1_035.0, 465.0, 1_142.0, 585.0, 2_418.0]
AVERAGE_KMH = 62
REST_SHARE = 0.25
PAST_STATUSES = [("delivered", 46), ("cancelled", 4)]
FUTURE_SHARE = 0.3
CURRENT_STATUSES = [
    ("in_transit", 42),
    ("dispatched", 17),
    ("delayed", 9),
    ("delivered", 16),
    ("planned", 12),
    ("cancelled", 4),
]
CURRENT_SHARE = {
    "in_transit": (0.1, 0.85),
    "delayed": (0.4, 0.9),
}
WAYPOINTS = [
    [
        ("Leiria", 39.7436, -8.8071),
        ("Coimbra", 40.2033, -8.4103),
        ("Aveiro", 40.6405, -8.6538),
    ],
    [
        ("Viseu", 40.661, -7.9097),
        ("Salamanca", 40.9701, -5.6635),
        ("Ávila", 40.6565, -4.6818),
    ],
    [
        ("Guadalajara", 40.633, -3.1669),
        ("Zaragoza", 41.6488, -0.8891),
        ("Lleida", 41.6176, 0.62),
    ],
    [
        ("Girona", 41.9794, 2.8214),
        ("Perpignan", 42.6887, 2.8948),
        ("Montpellier", 43.6108, 3.8767),
        ("Clermont-Ferrand", 45.7772, 3.087),
        ("Orléans", 47.903, 1.9093),
    ],
    [
        ("Auxerre", 47.7982, 3.5673),
        ("Dijon", 47.322, 5.0415),
        ("Mâcon", 46.3069, 4.8287),
    ],
    [
        ("Mulhouse", 47.7508, 7.3359),
        ("Stuttgart", 48.7758, 9.1829),
        ("Nuremberg", 49.4521, 11.0767),
        ("Leipzig", 51.3397, 12.3731),
    ],
    [
        ("Leipzig", 51.3397, 12.3731),
        ("Nuremberg", 49.4521, 11.0767),
        ("Ingolstadt", 48.7665, 11.4258),
    ],
    [
        ("Augsburg", 48.3705, 10.8978),
        ("Lyon", 45.764, 4.8357),
        ("Toulouse", 43.6047, 1.4442),
        ("Zaragoza", 41.6488, -0.8891),
        ("Madrid", 40.4168, -3.7038),
    ],
]
STOP_COUNTS = [(0, 5), (1, 3), (2, 2), (3, 1), (4, 1)]
CUSTOMERS = [
    "Atlantic Foods",
    "Iberia Medical",
    "Alpine Components",
    "Nord Market",
    "Seine Textiles",
    "Rhine Electronics",
    "Douro Wines",
    "Castilla Ceramics",
    "Lumière Pharma",
    "Bavaria Auto Parts",
    "Havel Furniture",
    "Garonne Organics",
]
TABLES = [
    "incidents",
    "maintenance_events",
    "telemetry_points",
    "shipments",
    "stops",
    "trips",
    "routes",
    "drivers",
    "vehicles",
    "depots",
    "regions",
]


def weighted(random: Random, options: list[tuple[Any, int]]) -> Any:
    return random.choices(
        [value for value, _ in options], [weight for _, weight in options]
    )[0]


Busy = dict[int, list[tuple[datetime, datetime]]]


def free(busy: Busy, owner: int, start: datetime, end: datetime) -> bool:
    spans = busy.get(owner, [])
    index = bisect_left(spans, (start, start))
    before = index > 0 and spans[index - 1][1] > start
    after = index < len(spans) and spans[index][0] < end
    return not (before or after)


def assign(
    busy: Busy,
    count: int,
    preferred: int,
    start: datetime,
    end: datetime,
    depot: int,
    taken: set[int],
) -> int | None:
    own = [
        owner
        for owner in range(count)
        if owner % len(DEPOTS) == depot and owner not in taken
    ]
    if not own:
        return None
    first = own.index(preferred) if preferred in own else preferred % len(own)
    for step in range(len(own)):
        owner = own[(first + step) % len(own)]
        if free(busy, owner, start, end):
            insort(busy.setdefault(owner, []), (start, end))
            return owner
    return None


Pool = tuple[Busy, int, int, timedelta]


def book(
    vehicles: Pool,
    drivers: Pool,
    start: datetime,
    end: datetime,
    depot: int,
    taken: tuple[set[int], set[int]],
) -> tuple[int, int] | None:
    vehicle_busy, vehicle_count, vehicle, turnaround = vehicles
    driver_busy, driver_count, driver, rest = drivers
    held = assign(
        vehicle_busy, vehicle_count, vehicle, start, end + turnaround, depot, taken[0]
    )
    if held is None:
        return None
    staff = assign(
        driver_busy, driver_count, driver, start, end + rest, depot, taken[1]
    )
    if staff is None:
        vehicle_busy[held].remove((start, end + turnaround))
        return None
    return held, staff


def departure(random: Random, day: datetime) -> datetime:
    return day.replace(
        hour=weighted(random, DEPARTURE_HOURS), minute=random.choice(DEPARTURE_MINUTES)
    )


def lateness(random: Random, status: str) -> timedelta:
    low, high = DELAYED_MINUTES if status == "delayed" else ON_TIME_MINUTES
    return timedelta(minutes=random.randrange(low, high + 1))


def trip_hours(route: int) -> int:
    driving = ROUTE_KM[route] / AVERAGE_KMH
    return max(4, round(driving * (1 + REST_SHARE)))


def trip_stops(random: Random, route: int) -> list[tuple[str, float, float, float]]:
    origin = DEPOTS[route]
    target = DEPOTS[(route + 1) % 8]
    waypoints = WAYPOINTS[route]
    extra = min(weighted(random, STOP_COUNTS), len(waypoints))
    chosen = sorted(random.sample(range(len(waypoints)), extra))
    middle = [
        (
            waypoints[index][0],
            waypoints[index][1],
            waypoints[index][2],
            (index + 1) / (len(waypoints) + 1),
        )
        for index in chosen
    ]
    return [
        (f"{origin[0]} Distribution", origin[1], origin[2], 0.0),
        *((f"{name} drop-off", lat, lon, share) for name, lat, lon, share in middle),
        (f"{target[0]} Distribution", target[1], target[2], 1.0),
    ]


def driver_rows(drivers: int) -> list[tuple[Any, ...]]:
    random = Random(1702)
    used: set[str] = set()
    rows = []
    for i in range(drivers):
        country = DEPOT_COUNTRIES[i % 8]
        code, prefixes, digits, first_names, last_names = PEOPLE[country]
        name = f"{random.choice(first_names)} {random.choice(last_names)}"
        while name in used:
            name = f"{random.choice(first_names)} {random.choice(last_names)}"
        used.add(name)
        phone = "".join(
            [
                code,
                random.choice(prefixes),
                *(str(random.randrange(10)) for _ in range(digits)),
            ]
        )
        certifications = [
            {
                "name": certificate,
                "expires_at": (BASE_TIME + timedelta(days=random.randrange(20, 1_400)))
                .date()
                .isoformat(),
            }
            for certificate, share in CERTIFICATES
            if random.random() < share
        ]
        rows.append(
            (
                name,
                f"driver-{i + 1:03d}",
                i % 8 + 1,
                weighted(random, LICENSES),
                [phone],
                Jsonb(certifications),
            )
        )
    return rows


def vehicle_rows(vehicles: int) -> list[tuple[Any, ...]]:
    random = Random(3301)
    yard = Random(3307)
    rows = []
    for i in range(vehicles):
        kind, _, capacities, (low, high) = weighted(
            random, [(spec, spec[1]) for spec in VEHICLES]
        )
        _, latitude, longitude = DEPOTS[i % 8]
        rows.append(
            (
                i % 8 + 1,
                kind,
                f"FW-{i + 1:04d}",
                random.choice(capacities),
                weighted(
                    random, [("available", 14), ("maintenance", 2), ("offline", 1)]
                ),
                round(latitude + yard.uniform(-YARD_SPREAD, YARD_SPREAD), 5),
                round(longitude + yard.uniform(-YARD_SPREAD, YARD_SPREAD), 5),
                float(round(random.uniform(low, high), -1)),
            )
        )
    return rows


def maintenance_rows(vehicles: int) -> list[tuple[Any, ...]]:
    random = Random(4409)
    rows = []
    for i in range(vehicles):
        kind, note, (low, high) = random.choice(MAINTENANCE)
        scheduled = BASE_TIME + timedelta(
            days=random.randrange(-75, 21), hours=random.choice((7, 8, 9, 13, 14))
        )
        completed = (
            scheduled + timedelta(hours=random.randrange(2, 30))
            if scheduled + timedelta(days=1) < BASE_TIME
            else None
        )
        rows.append(
            (
                i + 1,
                kind,
                note,
                scheduled,
                completed,
                float(random.randrange(low, high)),
            )
        )
    return rows


def telemetry_rows(vehicles: int, points: int) -> Iterator[tuple[Any, ...]]:
    random = Random(621)
    for i in range(points):
        vehicle = i % vehicles
        _, latitude, longitude = DEPOTS[vehicle % len(DEPOTS)]
        yield (
            vehicle + 1,
            BASE_TIME
            - timedelta(days=90)
            + timedelta(seconds=i * 90 * 86400 / max(points, 1)),
            latitude + random.uniform(-0.4, 0.4),
            longitude + random.uniform(-0.4, 0.4),
            round(random.uniform(0, 115), 2),
            round(random.uniform(0.01, 0.4), 4),
        )


def copy_rows(
    connection: psycopg.Connection[Any],
    table: str,
    columns: str,
    rows: Iterable[tuple[Any, ...]],
) -> None:
    statement = sql.SQL("COPY {} ({}) FROM STDIN").format(
        sql.Identifier(table),
        sql.SQL(", ").join(sql.Identifier(column) for column in columns.split(",")),
    )
    with connection.cursor() as cursor, cursor.copy(statement) as copy:
        for row in rows:
            copy.write_row(row)


def seed(
    url: str,
    *,
    reset: bool = False,
    vehicles: int = 200,
    drivers: int = 300,
    trips: int = 20_000,
    telemetry: int = 1_000_000,
) -> dict[str, int]:
    if min(vehicles, drivers, trips) < 1 or telemetry < 0:
        raise ValueError(
            "Vehicle, driver and trip counts must be positive; telemetry cannot be negative"
        )
    with psycopg.connect(
        url.replace("postgresql+psycopg://", "postgresql://")
    ) as connection:
        database = connection.execute("SELECT current_database()").fetchone()
        if database is None or database[0] not in {"fleetwatch", "fleetwatch_test"}:
            raise ValueError(
                "Seed only supports fleetwatch and fleetwatch_test databases"
            )
        if reset:
            connection.execute(
                sql.SQL("TRUNCATE {} RESTART IDENTITY").format(
                    sql.SQL(", ").join(map(sql.Identifier, TABLES))
                )
            )
        elif connection.execute("SELECT count(*) FROM regions").fetchall()[0][0]:
            return {
                table: connection.execute(
                    sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table))
                ).fetchall()[0][0]
                for table in TABLES
            }
        copy_rows(
            connection,
            "regions",
            "name,kind,parent_id",
            [
                (name, "country", None)
                for name in ("Portugal", "Spain", "France", "Germany")
            ],
        )
        copy_rows(
            connection,
            "regions",
            "name,kind,parent_id",
            [
                (name, "region", i + 1)
                for i, name in enumerate(
                    ("Atlantic", "Iberian", "Seine-Rhône", "Central Europe")
                )
            ],
        )
        copy_rows(
            connection,
            "regions",
            "name,kind,parent_id",
            [(name, "depot", 5 + i // 2) for i, (name, _, _) in enumerate(DEPOTS)],
        )
        copy_rows(
            connection,
            "depots",
            "name,region_id,latitude,longitude",
            [
                (name + " Logistics", i + 9, lat, lon)
                for i, (name, lat, lon) in enumerate(DEPOTS)
            ],
        )
        copy_rows(
            connection,
            "vehicles",
            "depot_id,type,plate,capacity,status,latitude,longitude,odometer",
            vehicle_rows(vehicles),
        )
        copy_rows(
            connection,
            "drivers",
            "name,subject,depot_id,license_classes,phones,certifications",
            driver_rows(drivers),
        )
        copy_rows(
            connection,
            "routes",
            "name,origin_depot_id,destination_depot_id,distance_km",
            [
                (
                    f"{DEPOTS[i][0]} to {DEPOTS[(i + 1) % 8][0]}",
                    i + 1,
                    (i + 1) % 8 + 1,
                    ROUTE_KM[i],
                )
                for i in range(8)
            ],
        )
        random = Random(621)
        cargo = Random(5150)
        stopping = Random(7717)
        trip_rows: dict[int, tuple[Any, ...]] = {}
        stop_rows = []
        shipment_rows = []
        incident_rows = []
        positions: list[tuple[float, float, int]] = []
        vehicle_busy: Busy = {}
        driver_busy: Busy = {}
        active_vehicles: set[int] = set()
        active_drivers: set[int] = set()
        current = Random(9931)
        route_weights = [
            (route, round(1_000 / trip_hours(route))) for route in range(8)
        ]
        first = trips - min(vehicles, drivers, trips)
        for i in [*range(first, trips), *range(first)]:
            ongoing = i >= first
            status = (
                weighted(current, CURRENT_STATUSES)
                if ongoing
                else "planned"
                if random.random() < FUTURE_SHARE
                else weighted(random, PAST_STATUSES)
            )
            route = current.randrange(8) if ongoing else weighted(random, route_weights)
            day = random.randrange(90)
            if (BASE_TIME - timedelta(days=day)).weekday() >= 5 and (
                random.random() > WEEKEND_KEEP
            ):
                day = random.randrange(90)
            start = departure(random, BASE_TIME - timedelta(days=day))
            if status == "planned":
                days = 1 + random.randrange(PLANNED_HORIZON_HOURS // 24)
                if (BASE_TIME + timedelta(days=days)).weekday() >= 5 and (
                    random.random() > WEEKEND_KEEP
                ):
                    days = 1 + random.randrange(PLANNED_HORIZON_HOURS // 24)
                start = departure(random, BASE_TIME + timedelta(days=days))
                if start <= NOW:
                    start += timedelta(days=1)
            elif status == "dispatched":
                start = NOW + timedelta(
                    minutes=5 * round(current.randrange(*DISPATCH_LEAD_MINUTES) / 5)
                )
            elif status in CURRENT_SHARE:
                low, high = CURRENT_SHARE[status]
                elapsed = trip_hours(route) * 60 * current.uniform(low, high)
                start = NOW - timedelta(minutes=5 * round(elapsed / 5))
            end = start + timedelta(hours=trip_hours(route))
            if status == "delivered" and end + LATE_DELIVERY > NOW:
                early = (
                    end
                    + LATE_DELIVERY
                    - NOW
                    + DELIVERY_MARGIN
                    + timedelta(minutes=current.randrange(DELIVERY_SPREAD_MINUTES))
                )
                start -= early
                end -= early
            vehicle = i % vehicles
            driver = i % drivers
            active = status in {"dispatched", "in_transit", "delayed"}
            if status != "cancelled":
                for shift in [0] if active else RETRY_HOURS:
                    moved = timedelta(hours=-shift if status == "delivered" else shift)
                    booked = book(
                        (vehicle_busy, vehicles, vehicle, VEHICLE_TURNAROUND),
                        (driver_busy, drivers, driver, DRIVER_REST),
                        start + moved,
                        end + moved,
                        route,
                        (active_vehicles, active_drivers) if active else (set(), set()),
                    )
                    if booked is not None:
                        vehicle, driver = booked
                        start += moved
                        end += moved
                        if active:
                            active_vehicles.add(vehicle)
                            active_drivers.add(driver)
                        break
                else:
                    status = "cancelled"
            if status == "cancelled":
                vehicle = next(
                    (
                        owner
                        for owner in range(vehicles)
                        if owner % len(DEPOTS) == route
                    ),
                    vehicle,
                )
                driver = next(
                    (owner for owner in range(drivers) if owner % len(DEPOTS) == route),
                    driver,
                )
            late = lateness(current, status)
            actual_start = (
                start + timedelta(minutes=current.randrange(0, 25))
                if status in {"in_transit", "delivered", "delayed"}
                else None
            )
            actual_end = (
                end + timedelta(hours=3)
                if status == "delivered" and i % 7 == 0
                else end - timedelta(minutes=current.randrange(5, 40))
                if status == "delivered"
                else None
            )
            if status in {"dispatched", "in_transit", "delayed"}:
                origin = DEPOTS[route]
                target = DEPOTS[(route + 1) % 8]
                share = min(max((NOW - start) / (end - start), 0.1), 0.9)
                positions.append(
                    (
                        round(origin[1] + (target[1] - origin[1]) * share, 5),
                        round(origin[2] + (target[2] - origin[2]) * share, 5),
                        vehicle + 1,
                    )
                )
            trip_rows[i] = (
                route + 1,
                vehicle + 1,
                driver + 1,
                status,
                start,
                end,
                actual_start,
                actual_end,
            )
            for sequence, (name, latitude, longitude, share) in enumerate(
                trip_stops(stopping, route), start=1
            ):
                planned_eta = start + (end - start) * share
                eta = planned_eta
                arrived = (
                    actual_start + (actual_end - actual_start) * share
                    if actual_start is not None and actual_end is not None
                    else actual_start
                    if actual_start is not None and share == 0.0
                    else None
                )
                if status in CURRENT_SHARE and share > 0.0:
                    expected = planned_eta + late * share
                    if expected <= NOW:
                        arrived = expected
                    else:
                        eta = planned_eta + late
                stop_rows.append(
                    (i + 1, sequence, name, latitude, longitude, eta, arrived)
                )
            shipment_rows.append(
                (
                    i + 1,
                    float(round(cargo.lognormvariate(6.4, 1.0), 1)),
                    round(cargo.uniform(0.4, 32.0), 1),
                    cargo.choice(CUSTOMERS),
                    end + timedelta(hours=2),
                    actual_end,
                )
            )
            if (
                i % 17 == 0
                and actual_start is not None
                and start + timedelta(hours=1) <= NOW
            ):
                kind, note = INCIDENTS[(i // 17) % len(INCIDENTS)]
                place = DEPOTS[route][0]
                incident_rows.append(
                    (
                        i + 1,
                        kind,
                        weighted(
                            cargo,
                            [("low", 5), ("medium", 4), ("high", 2), ("critical", 1)],
                        ),
                        note.format(place=place),
                        start + timedelta(minutes=cargo.randrange(20, 60)),
                    )
                )
        copy_rows(
            connection,
            "trips",
            "route_id,vehicle_id,driver_id,status,scheduled_start,scheduled_end,actual_start,actual_end",
            [trip_rows[i] for i in range(trips)],
        )
        connection.execute(
            "UPDATE vehicles SET status = 'on_route' WHERE EXISTS (SELECT 1 FROM trips WHERE trips.vehicle_id = vehicles.id AND trips.status IN ('dispatched','in_transit','delayed'))"
        )
        with connection.cursor() as cursor:
            cursor.executemany(
                "UPDATE vehicles SET latitude = %s, longitude = %s WHERE id = %s",
                positions,
            )
        copy_rows(
            connection,
            "stops",
            "trip_id,sequence,name,latitude,longitude,eta,arrived_at",
            stop_rows,
        )
        copy_rows(
            connection,
            "shipments",
            "trip_id,weight,volume,customer,sla_deadline,delivered_at",
            shipment_rows,
        )
        copy_rows(
            connection,
            "incidents",
            "trip_id,type,severity,notes,occurred_at",
            incident_rows,
        )
        copy_rows(
            connection,
            "maintenance_events",
            "vehicle_id,type,notes,scheduled_at,completed_at,cost",
            maintenance_rows(vehicles),
        )
        telemetry_indexes = {
            "idx_telemetry_points_position": "USING gist (position)",
            "ix_telemetry_points_ts": "(ts)",
            "ix_telemetry_points_vehicle_id_ts_id": "(vehicle_id, ts, id)",
        }
        for name in telemetry_indexes:
            connection.execute(sql.SQL("DROP INDEX {}").format(sql.Identifier(name)))
        rows = telemetry_rows(vehicles, telemetry)
        from itertools import islice

        while chunk := list(islice(rows, 10_000)):
            copy_rows(
                connection,
                "telemetry_points",
                "vehicle_id,ts,latitude,longitude,speed,fuel",
                chunk,
            )
        for name, definition in telemetry_indexes.items():
            connection.execute(
                sql.SQL("CREATE INDEX {} ON telemetry_points {}").format(
                    sql.Identifier(name), sql.SQL(definition)
                )
            )
        for table in TABLES:
            connection.execute(sql.SQL("ANALYZE {}").format(sql.Identifier(table)))
        return {
            table: connection.execute(
                sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table))
            ).fetchall()[0][0]
            for table in TABLES
        }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true")
    parser.add_argument("--vehicles", type=int, default=200)
    parser.add_argument("--drivers", type=int, default=300)
    parser.add_argument("--trips", type=int, default=20_000)
    parser.add_argument("--telemetry", type=int, default=1_000_000)
    args = parser.parse_args()
    url = os.environ.get(
        "DATABASE_URL",
        "postgresql+psycopg://fleetwatch:fleetwatch@localhost:54330/fleetwatch",
    )
    print(seed(url, **vars(args)))


if __name__ == "__main__":
    main()
