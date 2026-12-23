"""Start the portal: python3 run.py

Installs Flask into ./vendor on the first run, seeds the database if it is
missing, and serves the app. If it has to install anything it restarts itself
once, so the very first `python3 run.py` ends with a running server.
"""
import importlib
import os
import subprocess
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
VENDOR = os.path.join(BASE_DIR, "vendor")
sys.path.insert(0, VENDOR)


def ensure_flask():
    """Return True when something was installed and the process must restart."""
    try:
        importlib.invalidate_caches()
        import flask  # noqa: F401
        return False
    except ImportError:
        pass
    print("Flask is not installed yet - installing it into ./vendor (one time)...")
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "--quiet",
                               "--target", VENDOR, "-r", os.path.join(BASE_DIR, "requirements.txt")])
    except subprocess.CalledProcessError:
        print("")
        print("Could not install Flask automatically. Run:")
        print("  python3 -m pip install -r requirements.txt")
        print("then start this script again.")
        raise SystemExit(1)
    print("Done.")
    return True


def ensure_db():
    db = os.environ.get("NDB_DB", os.path.join(BASE_DIR, "bank.db"))
    if not os.path.exists(db):
        print("Seeding the database...")
        sys.path.insert(0, BASE_DIR)
        import init_db
        init_db.build(db)
        print("Database ready: " + db)


if __name__ == "__main__":
    if ensure_flask():
        # the packages just landed in ./vendor: restart so this run ends with a server
        os.execv(sys.executable, [sys.executable] + sys.argv)
    ensure_db()
    sys.path.insert(0, BASE_DIR)
    import app as application
    port = os.environ.get("PORT", "5001")
    print("Nile Delta Bank on http://127.0.0.1:" + port)
    application.app.run(host=os.environ.get("NDB_HOST", "0.0.0.0"), port=int(port),
                        debug=os.environ.get("NDB_DEBUG", "0") == "1")
