import json
import os
import signal
import sys


depth = int(sys.argv[1])
pid_file = sys.argv[2]
pids = []
for level in range(depth):
    pids.append(os.getpid())
    if level:
        os.setsid()
    signal.alarm(20)  # Bound the fixture even with a broken supervisor.
    if level < depth - 1 and os.fork() > 0:
        while True:
            signal.pause()

with open(f"{pid_file}.tmp", "w", encoding="ascii") as result:
    json.dump(pids, result)
os.rename(f"{pid_file}.tmp", pid_file)
while True:
    signal.pause()
