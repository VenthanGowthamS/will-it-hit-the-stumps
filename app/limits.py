"""In-memory limits. Safe because Cloud Run runs at most one instance."""

from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from datetime import datetime, timezone


class RateLimiter:
    """At most `limit` calls per `window_s` seconds per key."""

    def __init__(self, limit: int = 10, window_s: float = 60.0, clock=time.monotonic):
        self.limit = limit
        self.window_s = window_s
        self.clock = clock
        self.hits: dict[str, deque] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = self.clock()
        q = self.hits[key]
        while q and now - q[0] >= self.window_s:
            q.popleft()
        if len(q) >= self.limit:
            return False
        q.append(now)
        return True


class DailyCap:
    """At most `cap` LLM calls per UTC day."""

    def __init__(self, cap: int | None = None, today=lambda: datetime.now(timezone.utc).date()):
        self.cap = cap if cap is not None else int(os.environ.get("LLM_DAILY_CAP", "300"))
        self.today = today
        self.day = today()
        self.used = 0

    def take(self) -> bool:
        if self.today() != self.day:
            self.day, self.used = self.today(), 0
        if self.used >= self.cap:
            return False
        self.used += 1
        return True
