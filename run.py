"""Start both Nile Delta Bank builds with one command.

    python3 run.py

The vulnerable build comes up on port 5000 and the secure build on port 5001,
on every network interface, so the site can also be opened from a phone on the
same network. Ctrl+C stops both. Works on Windows, macOS and Linux.
"""
import os
import signal
import socket
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
BUILDS = [
    ("vulnerable", 5000, "deliberately insecure"),
    ("secure", 5001, "the fixed build"),
]


def lan_address():
    """The machine's own IPv4 address on the local network, or None."""
    sock = None
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.4)
        # a UDP connect sends nothing; it only asks the OS which interface it would use
        sock.connect(("8.8.8.8", 80))
        address = sock.getsockname()[0]
        if address and not address.startswith("127.") and address != "0.0.0.0":
            return address
    except OSError:
        pass
    finally:
        if sock is not None:
            sock.close()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            address = info[4][0]
            if address and not address.startswith("127."):
                return address
    except OSError:
        pass
    return None


def start(name, port):
    folder = os.path.join(ROOT, name)
    env = dict(os.environ)
    env["PORT"] = str(port)
    env["NDB_HOST"] = "0.0.0.0"
    kwargs = {"cwd": folder, "env": env}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    return subprocess.Popen([sys.executable, os.path.join(folder, "run.py")], **kwargs)


def main():
    address = lan_address()
    print("Starting both builds...", flush=True)
    print("")
    processes = []
    for name, port, note in BUILDS:
        processes.append((name, port, note, start(name, port)))

    deadline = time.time() + 40
    ready = {}
    for name, port, note, process in processes:
        ready[port] = False
        while time.time() < deadline:
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                    ready[port] = True
                    break
            except OSError:
                time.sleep(0.3)

    print("", flush=True)
    print("Nile Delta Bank is running", flush=True)
    print("")
    for name, port, note, process in processes:
        local = "http://127.0.0.1:%d" % port
        network = "http://%s:%d" % (address, port) if address else local
        state = "" if ready.get(port) else "  (not answering yet - see the output above)"
        print("  %-11s %s   %s   %s%s" % (name, local, network, note, state), flush=True)
    print("")
    if address:
        print("  Anyone on your network can open the vulnerable build at http://%s:5000" % address, flush=True)
        print("  Only run this on a network you trust, and stop it when you are done.", flush=True)
    else:
        print("  Could not detect a local network address, so only this machine can reach the builds.")
        print("  The vulnerable build is still deliberately insecure: keep it off untrusted networks.")
    print("", flush=True)
    print("Press Ctrl+C to stop both builds.", flush=True)

    try:
        while True:
            time.sleep(0.5)
            if all(process.poll() is not None for _, _, _, process in processes):
                print("Both builds stopped on their own. Check the output above.")
                return 1
    except KeyboardInterrupt:
        print("")
        print("Stopping both builds...", flush=True)
        stop_all(processes)
        print("Stopped. Nothing is listening on 5000 or 5001 any more.", flush=True)
        return 0


def stop_all(processes):
    """Stop each build and everything it started (the vulnerable build runs a
    reloader child, so the whole process tree has to go)."""
    for _, _, _, process in processes:
        if process.poll() is not None:
            continue
        if os.name == "nt":
            try:
                subprocess.call(["taskkill", "/T", "/F", "/PID", str(process.pid)],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except OSError:
                pass
        else:
            try:
                os.killpg(os.getpgid(process.pid), signal.SIGTERM)
            except OSError:
                try:
                    process.terminate()
                except OSError:
                    pass
    for _, _, _, process in processes:
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            try:
                process.kill()
                process.wait(timeout=5)
            except (OSError, subprocess.TimeoutExpired):
                pass


def _interrupt(signum, frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    # install the handlers explicitly: a shell that started us in the background
    # may have set SIGINT to ignore, and then Ctrl+C would do nothing
    signal.signal(signal.SIGINT, _interrupt)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _interrupt)
    sys.exit(main())
