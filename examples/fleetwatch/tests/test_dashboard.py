from datetime import timedelta
from typing import Any

from fleetwatch.context import Context
from fleetwatch.schema import schema


async def test_dashboard_math_uses_delivery_and_deadlines(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    trips = sample["trips"]
    trips[0].status = "delivered"
    trips[0].actual_start = trips[0].scheduled_start
    trips[0].actual_end = trips[0].scheduled_end - timedelta(minutes=5)
    trips[1].status = "delivered"
    trips[1].actual_start = trips[1].scheduled_start
    trips[1].actual_end = trips[1].scheduled_end + timedelta(minutes=20)
    await dispatcher.session.flush()
    result = await schema.execute(
        """query {
      dashboard(start:"2026-10-30T00:00:00Z", end:"2026-11-03T00:00:00Z", asOf:"2026-11-03T00:00:00Z") {
        deliveredTrips onTimePercentage slaBreaches
      }
      tripsByStatusPerDay(start:"2026-10-30T00:00:00Z",end:"2026-11-03T00:00:00Z",first:100) {
        totalCount edges {node {day status count}}
      }
      fuelPerVehicle(start:"2026-10-30T00:00:00Z",end:"2026-10-31T00:00:00Z",first:100) {
        totalCount edges {node {vehicleId litres}}
      }
      activityHeatmap(start:"2026-10-30T00:00:00Z",end:"2026-10-31T00:00:00Z",first:100) {
        totalCount edges {node {hour weekday count}}
      }
    }""",
        context_value=dispatcher,
    )
    assert not result.errors
    assert result.data is not None
    data = result.data
    assert data["dashboard"] == {
        "deliveredTrips": 2,
        "onTimePercentage": 50.0,
        "slaBreaches": 9,
    }
    assert data["tripsByStatusPerDay"]["totalCount"] == 4
    assert sum(e["node"]["count"] for e in data["tripsByStatusPerDay"]["edges"]) == 9
    assert sorted(e["node"]["litres"] for e in data["fuelPerVehicle"]["edges"]) == [
        6.0,
        9.0,
        12.0,
    ]
    assert [e["node"]["count"] for e in data["activityHeatmap"]["edges"]] == [3, 3, 3]
    assert all(e["node"]["weekday"] == 5 for e in data["activityHeatmap"]["edges"])
