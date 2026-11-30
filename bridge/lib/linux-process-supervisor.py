import ctypes
import json
import os
import select
import signal
import subprocess
import sys
import time


CONTROL_FD = 3
CHILDREN = "/proc/thread-self/children"
PR_SET_CHILD_SUBREAPER = 36
RETRY_SECONDS = 0.1
CLEANUP_SECONDS = 5
stopping = False


def child_pids():
    with open(CHILDREN, encoding="ascii") as children:
        return [int(pid) for pid in children.read().split()]


def make_subreaper():
    if sys.version_info < (3, 7):
        raise RuntimeError("unsupported Python")
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) != 0:
        raise OSError("cannot become a Linux child subreaper")
    child_pids()


def notify(status):
    try:
        os.write(CONTROL_FD, status)
    except OSError:
        pass  # The owner may have exited.


def drain_signals(notifications):
    try:
        while os.read(notifications, 4096):
            pass
    except BlockingIOError:
        pass


def cleanup(notifications):
    deadline = time.monotonic() + CLEANUP_SECONDS
    late = False
    while True:
        drain_signals(notifications)
        try:
            while os.waitpid(-1, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
            return
        # The kernel reparents orphans to this subreaper even if they called setsid.
        # Kill successive levels and reap before inspecting again. Any direct child
        # that exits between enumeration and signal keeps its PID until we reap it.
        try:
            children = child_pids()
        except OSError:
            children = []
        for pid in children:
            try:
                os.kill(pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass
        remaining = deadline - time.monotonic()
        if not late and remaining <= 0:
            notify(b"C")
            late = True
        # SIGCHLD advances cleanup immediately. Retry even without an exit when a
        # kernel procfs read races with reparenting or a signal could not be sent.
        select.select([notifications], [], [], RETRY_SECONDS if late else min(RETRY_SECONDS, remaining))


def request_stop(_signal, _frame):
    global stopping
    stopping = True


def child_changed(_signal, _frame):
    pass


def supervise(control, notifications):
    descriptor = json.loads(control.readline())
    if stopping or select.select([control], [], [], 0)[0]:
        return 128 + signal.SIGTERM
    child = subprocess.Popen([descriptor["command"], *descriptor["args"]],
                             env=descriptor["env"], close_fds=True)
    status = None
    try:
        while not stopping:
            status = child.poll()
            if status is not None:
                break
            # After the descriptor, readability means the owner closed its write
            # end or the kernel closed it when the owner died.
            ready, _, _ = select.select([control, notifications], [], [])
            if control in ready:
                break
            drain_signals(notifications)
    finally:
        cleanup(notifications)
    if status is None:
        return 128 + signal.SIGTERM
    return status if status >= 0 else 128 - status


def main():
    make_subreaper()
    for stop_signal in (signal.SIGHUP, signal.SIGINT, signal.SIGTERM):
        signal.signal(stop_signal, request_stop)
    signal.signal(signal.SIGCHLD, child_changed)
    notifications, wakeup = os.pipe2(os.O_NONBLOCK | os.O_CLOEXEC)
    signal.set_wakeup_fd(wakeup, warn_on_full_buffer=False)
    try:
        if sys.argv[1:] == ["--check"]:
            return 0
        with os.fdopen(CONTROL_FD, "rb", closefd=False) as control:
            return supervise(control, notifications)
    finally:
        signal.set_wakeup_fd(-1)
        os.close(notifications)
        os.close(wakeup)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (KeyError, OSError, RuntimeError, TypeError, ValueError):
        notify(b"E")
        sys.exit(125)
