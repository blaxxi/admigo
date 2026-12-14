import os
from datetime import timedelta
from typing import Any

import psycopg
import pytest
from psycopg import sql

from fleetwatch.seed import BASE_TIME, NOW, seed, telemetry_rows


def test_telemetry_determinism_and_bounds() -> None:
    rows = list(telemetry_rows(3, 100))
    assert rows == list(telemetry_rows(3, 100))
    assert len(rows) == 100
    assert {row[0] for row in rows} == {1, 2, 3}
    assert all(
        row[1] < BASE_TIME
        and -90 <= row[2] <= 90
        and -180 <= row[3] <= 180
        and row[4] >= 0
        and row[5] >= 0
        for row in rows
    )


def test_seed_database_invariants() -> None:
    url = os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    )
    if (
        psycopg.conninfo.conninfo_to_dict(
            url.replace("postgresql+psycopg://", "postgresql://")
        ).get("dbname")
        != "fleetwatch_test"
    ):
        pytest.fail("Seed integration tests require the fleetwatch_test database")
    url = url.replace("postgresql+psycopg://", "postgresql://")
    try:
        connection = psycopg.connect(url, connect_timeout=2)
    except psycopg.OperationalError:
        pytest.skip("fleetwatch_test PostgreSQL is unavailable")
    with connection:
        if connection.execute("SELECT to_regclass('trips')").fetchone() == (None,):
            pytest.skip("Apply migrations to fleetwatch_test before integration tests")
    counts = seed(url, reset=True, vehicles=4, drivers=5, trips=12, telemetry=100)
    assert counts["vehicles"] == 4
    assert counts["drivers"] == 5
    assert counts["trips"] == 12
    assert 24 <= counts["stops"] <= 72
    assert counts["telemetry_points"] == 100
    assert seed(url, vehicles=4, drivers=5, trips=12, telemetry=100) == counts
    with psycopg.connect(url) as connection:
        assert connection.execute(
            "SELECT subject FROM drivers WHERE id = 1"
        ).fetchone() == ("driver-001",)
        assert connection.execute(
            "SELECT count(*) FROM telemetry_points WHERE ST_SRID(position) != 4326 OR ST_X(position) != longitude"
        ).fetchone() == (0,)
        assert (
            connection.execute(
                "SELECT vehicle_id FROM trips WHERE status IN ('dispatched','in_transit','delayed') GROUP BY vehicle_id HAVING count(*) > 1"
            ).fetchall()
            == []
        )
        assert (
            connection.execute(
                "SELECT driver_id FROM trips WHERE status IN ('dispatched','in_transit','delayed') GROUP BY driver_id HAVING count(*) > 1"
            ).fetchall()
            == []
        )
        assert connection.execute(
            "SELECT count(*) FROM vehicles v WHERE (v.status = 'on_route') != EXISTS (SELECT 1 FROM trips t WHERE t.vehicle_id = v.id AND t.status IN ('dispatched','in_transit','delayed'))"
        ).fetchone() == (0,)
        assert connection.execute(
            "SELECT count(*) FROM trips WHERE status = 'delivered' AND (scheduled_end > %s OR actual_end > %s)",
            (BASE_TIME, BASE_TIME),
        ).fetchone() == (0,)
        assert connection.execute(
            "SELECT count(*) FROM vehicles v JOIN depots d ON (v.latitude, v.longitude) = (d.latitude, d.longitude)"
        ).fetchone() == (0,)
        assert connection.execute(
            "SELECT count(*) = count(DISTINCT (latitude, longitude)) FROM vehicles"
        ).fetchone() == (True,)
        before = {
            table: connection.execute(
                sql.SQL("SELECT * FROM {} ORDER BY id LIMIT 5").format(
                    sql.Identifier(table)
                )
            ).fetchall()
            for table in ("drivers", "trips", "telemetry_points")
        }
    assert (
        seed(url, reset=True, vehicles=4, drivers=5, trips=12, telemetry=100) == counts
    )
    with psycopg.connect(url) as connection:
        after = {
            table: connection.execute(
                sql.SQL("SELECT * FROM {} ORDER BY id LIMIT 5").format(
                    sql.Identifier(table)
                )
            ).fetchall()
            for table in before
        }
    assert before == after


def test_seed_never_books_a_vehicle_or_driver_twice() -> None:
    url = os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    ).replace("postgresql+psycopg://", "postgresql://")
    try:
        connection = psycopg.connect(url, connect_timeout=2)
    except psycopg.OperationalError:
        pytest.skip("fleetwatch_test PostgreSQL is unavailable")
    with connection:
        if connection.execute("SELECT to_regclass('trips')").fetchone() == (None,):
            pytest.skip("Apply migrations to fleetwatch_test before integration tests")
    seed(url, reset=True, vehicles=3, drivers=3, trips=90, telemetry=10)
    with psycopg.connect(url) as connection:
        for owner in ("vehicle_id", "driver_id"):
            assert connection.execute(
                sql.SQL(
                    "SELECT count(*) FROM trips a JOIN trips b"
                    " ON a.{owner} = b.{owner} AND a.id < b.id"
                    " WHERE a.status != 'cancelled' AND b.status != 'cancelled'"
                    " AND a.scheduled_start < b.scheduled_end"
                    " AND b.scheduled_start < a.scheduled_end"
                ).format(owner=sql.Identifier(owner))
            ).fetchone() == (0,)
        assert connection.execute(
            "SELECT count(*) FROM trips WHERE status = 'planned' AND scheduled_start <= %s",
            (NOW,),
        ).fetchone() == (0,)


def test_seed_trips_read_like_real_operations() -> None:
    url = os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    ).replace("postgresql+psycopg://", "postgresql://")
    try:
        connection = psycopg.connect(url, connect_timeout=2)
    except psycopg.OperationalError:
        pytest.skip("fleetwatch_test PostgreSQL is unavailable")
    with connection:
        if connection.execute("SELECT to_regclass('trips')").fetchone() == (None,):
            pytest.skip("Apply migrations to fleetwatch_test before integration tests")
    seed(url, reset=True, vehicles=40, drivers=60, trips=800, telemetry=10)
    with psycopg.connect(url) as connection:

        def one(query: str) -> Any:
            row = connection.execute(query).fetchone()
            assert row is not None
            return row[0]

        canceled = one("SELECT avg((status = 'cancelled')::int)::float FROM trips")
        assert 0.03 <= canceled <= 0.1
        assert (
            one(
                "SELECT count(*) FROM incidents i JOIN trips t ON t.id = i.trip_id"
                " WHERE t.actual_start IS NULL"
            )
            == 0
        )
        assert (
            one("SELECT min(n) FROM (SELECT count(*) n FROM stops GROUP BY trip_id) s")
            == 2
        )
        assert (
            one("SELECT max(n) FROM (SELECT count(*) n FROM stops GROUP BY trip_id) s")
            <= 6
        )
        assert (
            one(
                "SELECT count(*) FROM (SELECT trip_id FROM stops GROUP BY trip_id"
                " HAVING count(*) > 2) s"
            )
            > 0
        )
        assert (
            one(
                "SELECT count(*) FROM trips t JOIN routes r ON r.id = t.route_id"
                " WHERE extract(epoch FROM t.scheduled_end - t.scheduled_start) / 3600"
                " < r.distance_km / 90"
            )
            == 0
        )


def test_seed_active_trips_do_not_repeat_one_pattern() -> None:
    url = os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    ).replace("postgresql+psycopg://", "postgresql://")
    try:
        connection = psycopg.connect(url, connect_timeout=2)
    except psycopg.OperationalError:
        pytest.skip("fleetwatch_test PostgreSQL is unavailable")
    with connection:
        if connection.execute("SELECT to_regclass('trips')").fetchone() == (None,):
            pytest.skip("Apply migrations to fleetwatch_test before integration tests")
    seed(url, reset=True, vehicles=120, drivers=120, trips=900, telemetry=10)
    with psycopg.connect(url) as connection:
        counts: dict[str, int] = dict(
            connection.execute(
                "SELECT status, count(*) FROM trips"
                " WHERE status IN ('dispatched', 'in_transit', 'delayed')"
                " GROUP BY status"
            ).fetchall()
        )
        assert len(counts) == 3
        assert max(counts.values()) - min(counts.values()) >= 10
        for status in counts:
            starts = connection.execute(
                "SELECT count(DISTINCT scheduled_start), count(*) FROM trips"
                " WHERE status = %s",
                (status,),
            ).fetchone()
            assert starts is not None
            assert starts[0] >= starts[1] * 0.6
        arrivals = connection.execute(
            "SELECT count(DISTINCT (route_id, scheduled_end)), count(*) FROM trips"
            " WHERE status = 'delayed'"
        ).fetchone()
        assert arrivals is not None
        assert arrivals[0] >= arrivals[1] * 0.8
        routes = connection.execute(
            "SELECT count(DISTINCT route_id) FROM trips WHERE status = 'delayed'"
        ).fetchone()
        assert routes is not None
        assert routes[0] >= min(4, counts["delayed"])


def test_seed_values_look_like_a_real_fleet() -> None:
    url = os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    ).replace("postgresql+psycopg://", "postgresql://")
    try:
        connection = psycopg.connect(url, connect_timeout=2)
    except psycopg.OperationalError:
        pytest.skip("fleetwatch_test PostgreSQL is unavailable")
    with connection:
        if connection.execute("SELECT to_regclass('trips')").fetchone() == (None,):
            pytest.skip("Apply migrations to fleetwatch_test before integration tests")
    seed(url, reset=True, vehicles=24, drivers=30, trips=120, telemetry=100)
    with psycopg.connect(url) as connection:

        def column(query: str) -> list[Any]:
            return [row[0] for row in connection.execute(query).fetchall()]

        def steps(values: list[Any]) -> set[Any]:
            return {round(b - a, 3) for a, b in zip(values, values[1:])}

        names = column("SELECT name FROM drivers ORDER BY id")
        surnames = [name.split(" ", 1)[1] for name in names]
        assert len(set(names)) == len(names)
        assert len(set(surnames[:10])) >= 8
        phones = column("SELECT phones[1] FROM drivers ORDER BY id")
        assert len(set(phones)) == len(phones)
        assert len({phone[:4] for phone in phones}) >= 3
        assert len(steps([int(phone[-6:]) for phone in phones])) > 5
        assert len(steps(column("SELECT odometer FROM vehicles ORDER BY id"))) > 5
        assert len(steps(column("SELECT weight FROM shipments ORDER BY id"))) > 5
        assert len(steps(column("SELECT volume FROM shipments ORDER BY id"))) > 5
        assert len(set(column("SELECT type FROM maintenance_events"))) >= 3
        assert len(steps(column("SELECT cost FROM maintenance_events ORDER BY id"))) > 5
        assert len(set(column("SELECT license_classes::text FROM drivers"))) >= 3
        assert len(set(column("SELECT certifications::text FROM drivers"))) >= 3


def test_migration_roundtrip() -> None:
    import subprocess
    import sys
    from pathlib import Path

    url = os.environ.get(
        "MIGRATION_TEST_DATABASE_URL",
        "postgresql://fleetwatch:fleetwatch@localhost:54330/fleetwatch_migration_test",
    ).replace("postgresql+psycopg://", "postgresql://")
    params = psycopg.conninfo.conninfo_to_dict(url)
    if params.get("dbname") != "fleetwatch_migration_test":
        pytest.fail("Migration tests require fleetwatch_migration_test")
    try:
        with psycopg.connect(
            psycopg.conninfo.make_conninfo(url, dbname="postgres"),
            connect_timeout=2,
            autocommit=True,
        ) as connection:
            if not connection.execute(
                "SELECT 1 FROM pg_database WHERE datname = %s",
                ("fleetwatch_migration_test",),
            ).fetchone():
                connection.execute("CREATE DATABASE fleetwatch_migration_test")
    except psycopg.OperationalError:
        pytest.skip("Migration PostgreSQL is unavailable")
    environment = {
        **os.environ,
        "DATABASE_URL": url.replace("postgresql://", "postgresql+psycopg://"),
    }
    directory = Path(__file__).resolve().parents[1]
    for action in (
        ("upgrade", "head"),
        ("downgrade", "base"),
        ("upgrade", "head"),
        ("check",),
    ):
        result = subprocess.run(
            [sys.executable, "-m", "alembic", *action],
            cwd=directory,
            env=environment,
            capture_output=True,
            text=True,
            timeout=60,
        )
        assert result.returncode == 0, result.stdout + result.stderr
        with psycopg.connect(url) as connection:
            revision = connection.execute(
                "SELECT version_num FROM alembic_version"
            ).fetchone()
            table = connection.execute("SELECT to_regclass('trips')").fetchone()
            if action[0] == "downgrade":
                assert revision is None
                assert table == (None,)
            else:
                assert revision == ("0001",)
                assert table == ("trips",)


def test_seed_schedules_read_like_a_dispatch_board() -> None:
    url = os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    ).replace("postgresql+psycopg://", "postgresql://")
    try:
        connection = psycopg.connect(url, connect_timeout=2)
    except psycopg.OperationalError:
        pytest.skip("fleetwatch_test PostgreSQL is unavailable")
    with connection:
        if connection.execute("SELECT to_regclass('trips')").fetchone() == (None,):
            pytest.skip("Apply migrations to fleetwatch_test before integration tests")
    seed(url, reset=True, vehicles=80, drivers=120, trips=2_000, telemetry=10)
    with psycopg.connect(url) as connection:

        def one(query: str, *args: Any) -> Any:
            row = connection.execute(query, args).fetchone()
            assert row is not None
            return row[0]

        recent = connection.execute(
            "SELECT count(DISTINCT scheduled_end), count(*) FROM trips"
            " WHERE status = 'delivered' AND scheduled_end > %s",
            (NOW - timedelta(days=1),),
        ).fetchone()
        assert recent is not None
        assert recent[0] >= recent[1] * 0.8
        planned = connection.execute(
            "SELECT count(DISTINCT scheduled_start), count(*),"
            " count(DISTINCT extract(minute FROM scheduled_start))"
            " FROM trips WHERE status = 'planned'"
        ).fetchone()
        assert planned is not None
        assert planned[0] >= planned[1] * 0.8
        assert planned[2] >= 3
        for owner, table in (("driver_id", "drivers"), ("vehicle_id", "vehicles")):
            assert (
                one(
                    sql.SQL(
                        "SELECT count(*) FROM trips t JOIN routes r ON r.id = t.route_id"
                        " JOIN {table} o ON o.id = t.{owner}"
                        " WHERE t.status != 'cancelled'"
                        " AND o.depot_id != r.origin_depot_id"
                    )
                    .format(table=sql.Identifier(table), owner=sql.Identifier(owner))
                    .as_string(connection)
                )
                == 0
            )
        assert (
            one(
                "SELECT count(*) FROM trips a JOIN trips b"
                " ON a.driver_id = b.driver_id AND a.id != b.id"
                " WHERE a.status != 'cancelled' AND b.status != 'cancelled'"
                " AND b.scheduled_start >= a.scheduled_start"
                " AND b.scheduled_start < a.scheduled_end + interval '8 hours'"
            )
            == 0
        )
        assert (
            one(
                "SELECT count(*) FROM stops s JOIN trips t ON t.id = s.trip_id"
                " WHERE t.status IN ('in_transit', 'delayed')"
                " AND s.arrived_at IS NULL AND s.eta < %s",
                NOW,
            )
            == 0
        )
        assert (
            one(
                "SELECT count(*) FROM stops s JOIN trips t ON t.id = s.trip_id"
                " WHERE t.status = 'delayed' AND s.arrived_at IS NULL"
                " AND s.eta <= t.scheduled_end - interval '1 minute'"
                " AND s.sequence = (SELECT max(sequence) FROM stops x"
                " WHERE x.trip_id = t.id)"
            )
            == 0
        )
