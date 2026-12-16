---
"@admigo/ui": patch
---

A record that left its lifecycle path (refunded, cancelled, failed) no longer shows an empty, dimmed stepper: the steps it reached stay done and the bar ends with its real status, in the destructive tone for a failure or cancellation and a neutral one otherwise. Without a status history the reached steps come from dated fields or the declared moves that lead to the status.
