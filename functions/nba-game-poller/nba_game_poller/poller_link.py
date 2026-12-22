"""How two pollers in different places keep track of each other.

Each one writes its own item in a small DynamoDB table every few seconds and reads the
other's. The main poller never waits for this: without the table it works as if it were alone.
"""
import threading
import time

TABLE_NAME = "PollerStatus"
MAIN, BACKUP = "main", "backup"
SYNC_SECONDS = 5
SILENT_SECONDS = 40  # without a sign of life, the other poller counts as down


class PollerLink:
    """`status` returns what to tell the other poller, or None while this one is stuck."""

    def __init__(self, client, poller_id, status, *, clock=time.monotonic, log=print):
        self.client = client
        self.poller_id = poller_id
        self.other_id = BACKUP if poller_id == MAIN else MAIN
        self.status = status
        self.clock = clock
        self.log = log
        self.started = f"{time.time():.0f}"
        self.count = 0
        self.other = None  # the other poller's last item
        self.changed_at = None  # when its beat was last seen to change
        self.read_at = None
        self.problems = {}

    def sync(self):
        self._attempt("write its status", self._write)
        self._attempt("read the other poller's status", self._read)

    def _attempt(self, what, step):
        try:
            step()
            problem = None
        except Exception as exc:
            problem = type(exc).__name__
            if self.problems.get(what) != problem:
                self.log(f"Link: could not {what}: {exc!r}")
        self.problems[what] = problem

    def _write(self):
        status = self.status()
        if status is None:
            return
        self.count += 1
        item = {
            "pollerId": {"S": self.poller_id},
            # Any change is a sign of life, so the two clocks don't have to agree.
            "beat": {"S": f"{self.started}-{self.count}"},
            "updatedAt": {"S": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())},
        }
        for name, value in status.items():
            item[name] = {"BOOL": value} if isinstance(value, bool) else {"N": f"{value or 0:.0f}"}
        self.client.put_item(TableName=TABLE_NAME, Item=item)

    def _read(self):
        item = self.client.get_item(
            TableName=TABLE_NAME, Key={"pollerId": {"S": self.other_id}}, ConsistentRead=True,
        ).get("Item")
        self.read_at = self.clock()
        other = {
            name: value.get("BOOL", value.get("S", float(value.get("N", 0))))
            for name, value in (item or {}).items()
        } or None
        if (other or {}).get("beat") != (self.other or {}).get("beat"):
            self.changed_at = self.read_at
        self.other = other

    @property
    def silent_seconds(self):
        """How long the other poller has shown no life, as of the last successful read. While
        this side can't read the table it learns nothing, so this doesn't grow. None if the
        other one has never been set up."""
        if self.other is None:
            return None
        return self.read_at - self.changed_at

    @property
    def is_other_alive(self):
        silent = self.silent_seconds
        return silent is not None and silent < SILENT_SECONDS

    @property
    def can_other_cover(self):
        """Whether the other poller is up and can reach the NBA feed."""
        return self.is_other_alive and bool(self.other.get("feedOk"))

    def backup_duty(self, is_feed_ok):
        """What a backup should be doing: "wait", take "turns" or do "all" of it. `is_feed_ok()`
        says whether it can reach the NBA feed itself."""
        main = self.other
        if main is None:
            return "wait"
        if not self.is_other_alive:
            return "all"
        if not main.get("feedOk", True):
            return "all" if is_feed_ok() else "wait"
        if main.get("turns") and main.get("polling") and is_feed_ok():
            return "turns"
        return "wait"

    def run(self, stop):
        while not stop.is_set():
            self.sync()
            stop.wait(SYNC_SECONDS)

    def start(self, stop):
        threading.Thread(target=self.run, args=(stop,), name="poller-link", daemon=True).start()
