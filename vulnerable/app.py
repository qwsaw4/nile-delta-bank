"""Nile Delta Bank - online banking portal.

*** VULNERABLE BUILD ***
Deliberately insecure, built for a university security assignment. Every
weakness is marked VULN. Run it on your own machine only.
"""
import datetime
import functools
import json
import os
import random
import sqlite3

from flask import (Flask, abort, flash, g, jsonify, redirect, render_template,
                   request, session, url_for)
from markupsafe import Markup, escape

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("NDB_DB", os.path.join(BASE_DIR, "bank.db"))
BUILD = "vulnerable"

app = Flask(__name__)

# VULN: hard-coded, guessable secret key
app.secret_key = "nile-delta-dev-secret-2026"
# VULN: session cookie readable by JavaScript, no SameSite, no Secure flag
app.config["SESSION_COOKIE_NAME"] = "ndb_vuln"
app.config["SESSION_COOKIE_HTTPONLY"] = False
app.config["SESSION_COOKIE_SAMESITE"] = None
app.config["SESSION_COOKIE_SECURE"] = False


# ---------------------------------------------------------------- database ---
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def q(sql, args=()):
    return get_db().execute(sql, args).fetchall()


def q1(sql, args=()):
    return get_db().execute(sql, args).fetchone()


def now():
    return datetime.datetime.now().isoformat(timespec="seconds")


def money(value):
    try:
        return "{:,.2f}".format(float(value))
    except (TypeError, ValueError):
        return str(value)


def rows_to_dicts(rows):
    return [dict(r) for r in rows]


app.jinja_env.filters["money"] = money


# ------------------------------------------------------- template helpers ---
ICONS = {
    "grid": '<path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z"/>',
    "wallet": '<path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M16 12h3"/>',
    "send": '<path d="M21 3 10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>',
    "file": '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    "card": '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    "bookmark": '<path d="M6 3h12v18l-6-4-6 4z"/>',
    "bell": '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M10.5 21a2 2 0 0 0 3 0"/>',
    "user": '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
    "users": '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-3.6 3-5.5 7-5.5s7 1.9 7 5.5"/><path d="M17 5.5a3 3 0 0 1 0 5.8"/><path d="M18.5 15.6c2.1.7 3.5 2.4 3.5 5.4"/>',
    "list": '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
    "search": '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    "shield": '<path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z"/>',
    "check": '<path d="M20 6 9 17l-5-5"/>',
    "arrow-right": '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
    "plus": '<path d="M12 5v14M5 12h14"/>',
}


def icon(name, size=18):
    body = ICONS.get(name, "")
    return Markup(
        '<svg class="ico" width="%d" height="%d" viewBox="0 0 24 24" fill="none" '
        'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" '
        'stroke-linejoin="round" aria-hidden="true">%s</svg>' % (size, size, body))


def initials(name):
    parts = [p for p in str(name or "").split() if p]
    return "".join(p[0].upper() for p in parts[:2])


def raw(value):
    """VULN: stored text is marked safe and rendered as HTML (stored XSS)."""
    return Markup("" if value is None else str(value))


def csrf_field():
    """VULN: no CSRF token is ever emitted."""
    return Markup("")


def csrf_value():
    return ""


app.jinja_env.globals.update(icon=icon, initials=initials, raw=raw,
                             csrf_field=csrf_field, csrf_value=csrf_value)


@app.context_processor
def inject_layout():
    path = request.path
    if path == "/admin":
        active = "admin"
    elif path.startswith("/admin/accounts"):
        active = "accounts_staff"
    elif path.startswith("/admin/customers"):
        active = "customers"
    elif path.startswith("/staff/customer"):
        active = "customers"
    elif path.startswith("/staff/search"):
        active = "customers"
    elif path.startswith("/staff/audit"):
        active = "audit"
    elif path == "/staff":
        active = "staff"
    elif path.startswith("/account") or path == "/accounts":
        active = "accounts"
    elif path.startswith("/statement"):
        active = "statements"
    elif path.startswith("/transfer"):
        active = "transfer"
    else:
        active = path.strip("/").split("/")[0] or "dashboard"

    unread = 0
    if session.get("uid"):
        try:
            row = q1("SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0",
                     (session["uid"],))
            unread = row["c"] if row else 0
        except sqlite3.Error:
            unread = 0
    return dict(active=active, unread=unread, build=BUILD,
                today=datetime.date.today().strftime("%d %B %Y"))


# ----------------------------------------------------------------- helpers ---
def login_required(view):
    @functools.wraps(view)
    def wrapped(**kwargs):
        if not session.get("uid"):
            return redirect(url_for("login", next=request.path))
        return view(**kwargs)

    return wrapped


def log_action(action, detail=""):
    db = get_db()
    db.execute(
        "INSERT INTO audit_log (ts, user_email, action, detail, ip) VALUES (?,?,?,?,?)",
        (now(), session.get("email", "-"), action, detail, request.remote_addr))
    db.commit()


def reference():
    return "NDB%08d" % random.randint(10000000, 99999999)


def parse_amount(value):
    return float(value)


def clamp_int(value, default, low=1, high=100):
    try:
        n = int(value)
    except (TypeError, ValueError):
        return default
    return max(low, min(high, n))


# ------------------------------------------------------------------- pages ---
@app.route("/")
def landing():
    if session.get("uid"):
        return redirect(url_for("dashboard"))
    return render_template("landing.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        email = request.form.get("email", "")
        password = request.form.get("password", "")

        # VULN: SQL injection - credentials are concatenated into the query
        sql = "SELECT * FROM users WHERE email = '%s' AND password = '%s'" % (email, password)
        try:
            user = q1(sql)
        except sqlite3.Error as exc:
            # VULN: the failing statement is shown to the browser
            return render_template("error.html", title="Database error", code=500,
                                   message=str(exc), detail=sql), 500

        if user:
            session["uid"] = user["id"]
            session["role"] = user["role"]
            session["name"] = user["full_name"]
            session["email"] = user["email"]
            session["branch"] = user["branch"]
            session["title"] = user["title"]
            log_action("login.success", user["email"])
            home = url_for("staff_home") if user["role"] == "staff" else url_for("dashboard")
            nxt = request.args.get("next") or home
            return redirect(nxt)

        log_action("login.failed", email)
        flash("Wrong email or password.", "error")
        return render_template("login.html", email=email), 401

    return render_template("login.html", email="")


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        f = request.form
        db = get_db()
        # VULN: SQL injection on every field, and the password is stored in clear text
        # VULN: the role is taken from the form, so anyone can register as staff
        role = f.get("role") or "customer"
        sql = ("INSERT INTO users (full_name, email, password, role, national_id, phone, city,"
               " created_at) VALUES ('%s','%s','%s','%s','%s','%s','%s','%s')"
               % (f.get("full_name", ""), f.get("email", ""), f.get("password", ""), role,
                  f.get("national_id", ""), f.get("phone", ""), f.get("city", ""), now()))
        try:
            db.execute(sql)
            db.commit()
        except sqlite3.Error as exc:
            return render_template("error.html", title="Registration failed", code=500,
                                   message=str(exc), detail=sql), 500

        uid = q1("SELECT last_insert_rowid() AS id")["id"]
        number = "10%08d" % (10000000 + uid)
        db.execute(
            "INSERT INTO accounts (account_number, user_id, kind, label, balance, opened_at)"
            " VALUES (?,?,?,?,?,?)",
            (number, uid, "current", "Everyday current account", 0, now()))
        db.commit()
        log_action("register", f.get("email", ""))
        return redirect(url_for("login"))

    return render_template("register.html")


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


@app.route("/dashboard")
@login_required
def dashboard():
    if session.get("role") == "staff":
        return redirect(url_for("staff_home"))
    uid = session["uid"]
    user = q1("SELECT * FROM users WHERE id = ?", (uid,))
    accounts = q("SELECT * FROM accounts WHERE user_id = ? ORDER BY id", (uid,))
    txs = q("SELECT t.*, a.account_number FROM transactions t JOIN accounts a ON a.id = t.account_id"
            " WHERE a.user_id = ? ORDER BY t.ts DESC LIMIT 8", (uid,))
    cutoff = (datetime.datetime.now() - datetime.timedelta(days=30)).isoformat(timespec="seconds")
    window = q1("SELECT"
                " COALESCE(SUM(CASE WHEN t.direction='credit' THEN t.amount END),0) AS income,"
                " COALESCE(SUM(CASE WHEN t.direction='debit' THEN t.amount END),0) AS spending,"
                " SUM(CASE WHEN t.direction='credit' THEN 1 ELSE 0 END) AS credits,"
                " SUM(CASE WHEN t.direction='debit' THEN 1 ELSE 0 END) AS debits"
                " FROM transactions t JOIN accounts a ON a.id = t.account_id"
                " WHERE a.user_id = ? AND t.ts >= ?", (uid, cutoff))
    total = sum(a["balance"] for a in accounts)
    savings_rows = [a for a in accounts if a["kind"] == "savings"]
    return render_template(
        "dashboard.html", user=user, accounts=accounts, txs=txs, total=total,
        money_in=window["income"] or 0, money_out=window["spending"] or 0,
        credits_30=window["credits"] or 0, debits_30=window["debits"] or 0,
        savings=sum(a["balance"] for a in savings_rows), savings_count=len(savings_rows))


@app.route("/accounts")
@login_required
def accounts():
    uid = session["uid"]
    rows = q("SELECT a.*, (SELECT COUNT(*) FROM transactions t WHERE t.account_id = a.id) AS n_tx"
             " FROM accounts a WHERE a.user_id = ? ORDER BY a.id", (uid,))
    cards = q1("SELECT COUNT(*) AS c FROM cards WHERE user_id = ?", (uid,))["c"]
    return render_template("accounts.html", accounts=rows,
                           total=sum(a["balance"] for a in rows),
                           current_total=sum(a["balance"] for a in rows if a["kind"] == "current"),
                           savings=sum(a["balance"] for a in rows if a["kind"] == "savings"),
                           card_count=cards)


@app.route("/account/<int:account_id>")
@login_required
def account(account_id):
    # VULN: IDOR - the id from the URL is never checked against the session user
    acc = q1("SELECT a.*, u.full_name, u.email, u.national_id, u.phone, u.city, u.created_at"
             " FROM accounts a JOIN users u ON u.id = a.user_id WHERE a.id = %d" % account_id)
    if not acc:
        abort(404)
    txs = q("SELECT * FROM transactions WHERE account_id = %d ORDER BY ts DESC LIMIT 25" % account_id)
    count = q1("SELECT COUNT(*) AS c FROM transactions WHERE account_id = %d" % account_id)["c"]
    cards = q("SELECT * FROM cards WHERE account_id = %d" % account_id)
    return render_template("account.html", acc=acc, txs=txs, count=count, cards=cards)


def statement_rows(account_id, frm, to, low, high, term, page, per=10):
    where = ["account_id = %d" % account_id]
    if frm:
        where.append("ts >= '%s'" % frm)
    if to:
        where.append("ts <= '%sT23:59:59'" % to)
    if low is not None:
        where.append("amount >= %s" % low)
    if high is not None:
        where.append("amount <= %s" % high)
    if term:
        # VULN: the search box is concatenated into the statement query too
        where.append("(counterparty LIKE '%%%s%%' OR note LIKE '%%%s%%' OR category LIKE '%%%s%%')"
                     % (term, term, term))
    clause = " AND ".join(where)
    total = q1("SELECT COUNT(*) AS c FROM transactions WHERE " + clause)["c"]
    sums = q1("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount END),0) AS income,"
              " COALESCE(SUM(CASE WHEN direction='debit' THEN amount END),0) AS spending"
              " FROM transactions WHERE " + clause)
    offset = (page - 1) * per
    rows = q("SELECT * FROM transactions WHERE " + clause +
             " ORDER BY ts DESC LIMIT %d OFFSET %d" % (per, offset))
    pages = max(1, (total + per - 1) // per)
    return rows, total, sums["income"] or 0, sums["spending"] or 0, pages


def statement_view(account_id):
    acc = q1("SELECT a.*, u.full_name FROM accounts a JOIN users u ON u.id = a.user_id"
             " WHERE a.id = %d" % account_id)
    if not acc:
        abort(404)
    period_end = datetime.date.today().isoformat()
    period_start = (datetime.date.today() - datetime.timedelta(days=180)).isoformat()
    page = clamp_int(request.args.get("page"), 1)
    rows, total, sum_in, sum_out, pages = statement_rows(
        account_id, period_start, period_end, None, None, "", page)
    return render_template("statements.html", acc=acc,
                           accounts=q("SELECT * FROM accounts WHERE user_id = ? ORDER BY id",
                                      (session["uid"],)),
                           txs=rows, total=total, sum_in=sum_in, sum_out=sum_out,
                           period_start=period_start, period_end=period_end, page=page, pages=pages,
                           q=request.args.get("q", ""))


@app.route("/statements")
@login_required
def statements():
    wanted = request.args.get("account")
    if wanted:
        return statement_view(int(wanted))
    first = q1("SELECT id FROM accounts WHERE user_id = ? ORDER BY id LIMIT 1", (session["uid"],))
    if not first:
        return redirect(url_for("dashboard"))
    return statement_view(first["id"])


@app.route("/statement/<int:account_id>")
@login_required
def statement(account_id):
    # VULN: the same IDOR on the statement
    return statement_view(account_id)


@app.route("/transfer", methods=["GET", "POST"])
@login_required
def transfer():
    accounts = q("SELECT * FROM accounts WHERE user_id = ? ORDER BY id", (session["uid"],))
    beneficiaries = q("SELECT * FROM beneficiaries WHERE user_id = ? ORDER BY name", (session["uid"],))
    if request.method == "POST":
        result = do_transfer(request.form)
        if result["error"]:
            return render_template("error.html", title="Transfer failed", code=result["code"],
                                   message=result["error"], detail=result.get("detail", "")), result["code"]
        return render_template("receipt.html", **result["data"])
    return render_template("transfer.html", accounts=accounts, beneficiaries=beneficiaries, form={})


def do_transfer(form):
    """VULN: no CSRF token, no ownership check, no sign check, no balance check, no limit."""
    db = get_db()
    src = q1("SELECT a.*, u.full_name FROM accounts a JOIN users u ON u.id = a.user_id"
             " WHERE a.id = %s" % (form.get("from_account") or 0))
    dst = q1("SELECT a.*, u.full_name FROM accounts a JOIN users u ON u.id = a.user_id"
             " WHERE a.account_number = '%s'" % (form.get("to_account", "")))
    if not src or not dst:
        return {"error": "That account number was not found.", "code": 400}
    try:
        amount = parse_amount(form.get("amount", "0"))
    except (TypeError, ValueError):
        return {"error": "could not convert string to float: %r" % form.get("amount"),
                "code": 500, "detail": "amount = float(%r)" % form.get("amount")}
    reference_no = form.get("reference") or reference()
    note = form.get("note", "")
    stamp = now()

    db.execute("UPDATE accounts SET balance = balance - %f WHERE id = %d" % (amount, src["id"]))
    db.execute("UPDATE accounts SET balance = balance + %f WHERE id = %d" % (amount, dst["id"]))
    src_after = q1("SELECT balance FROM accounts WHERE id = ?", (src["id"],))["balance"]
    dst_after = q1("SELECT balance FROM accounts WHERE id = ?", (dst["id"],))["balance"]
    for acc_id, signed, other, balance in ((src["id"], -amount, dst["account_number"], src_after),
                                           (dst["id"], amount, src["account_number"], dst_after)):
        db.execute(
            "INSERT INTO transactions (account_id, ts, amount, direction, category, counterparty, note,"
            " channel, reference, balance_after) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (acc_id, stamp, abs(amount), "debit" if signed < 0 else "credit", "Transfers",
             other, note, "Online", reference_no, balance))
    db.commit()
    log_action("transfer", "%s -> %s : %s" % (src["account_number"], dst["account_number"], amount))
    return {"error": None, "data": dict(
        src=src, dst=dst, amount=amount, reference=reference_no, balance=src_after,
        note=note, when=stamp[:16].replace("T", " "))}


@app.route("/cards")
@login_required
def cards():
    rows = q("SELECT c.*, a.label AS account_label, a.account_number FROM cards c"
             " JOIN accounts a ON a.id = c.account_id WHERE c.user_id = ? ORDER BY c.id",
             (session["uid"],))
    return render_template("cards.html", cards=rows)


@app.route("/cards/<int:card_id>/toggle", methods=["POST"])
@login_required
def card_toggle(card_id):
    # VULN: no CSRF token and no ownership check - any card id can be frozen
    db = get_db()
    card = q1("SELECT * FROM cards WHERE id = %d" % card_id)
    if not card:
        abort(404)
    new = "active" if card["status"] != "active" else "frozen"
    db.execute("UPDATE cards SET status = ? WHERE id = ?", (new, card_id))
    db.commit()
    log_action("card.%s" % new, "card %d" % card_id)
    return jsonify({"ok": True, "status": new})


@app.route("/beneficiaries")
@login_required
def beneficiaries():
    return render_template("beneficiaries.html")


@app.route("/notifications")
@login_required
def notifications():
    return render_template("notifications.html")


@app.route("/profile", methods=["GET", "POST"])
@login_required
def profile():
    uid = session["uid"]
    if request.method == "POST":
        f = request.form
        db = get_db()
        db.execute("UPDATE users SET phone = ?, city = ?, address = ?, employer = ? WHERE id = ?",
                   (f.get("phone", ""), f.get("city", ""), f.get("address", ""),
                    f.get("employer", ""), uid))
        # VULN: privilege escalation - a customer can post role=staff and keep it
        role = f.get("role")
        if role:
            db.execute("UPDATE users SET role = '%s' WHERE id = ?" % role, (uid,))
            session["role"] = role
        prefs = {"language": f.get("language", "en")}
        db.execute("UPDATE users SET preferences = ? WHERE id = ?", (str(prefs).replace("'", '"'), uid))
        db.commit()
        log_action("profile.update", "self service")
        return redirect(url_for("profile"))
    user = q1("SELECT * FROM users WHERE id = ?", (uid,))
    prefs = {}
    try:
        import json
        prefs = json.loads(user["preferences"] or "{}")
    except ValueError:
        prefs = {}
    count = q1("SELECT COUNT(*) AS c FROM accounts WHERE user_id = ?", (uid,))["c"]
    return render_template("profile.html", user=user, prefs=prefs, account_count=count)


@app.route("/profile/password", methods=["POST"])
@login_required
def change_password():
    f = request.form
    uid = session["uid"]
    user = q1("SELECT * FROM users WHERE id = ?", (uid,))
    # VULN: clear-text comparison and clear-text storage
    if not user or user["password"] != f.get("current_password", ""):
        return render_template("error.html", title="Password not changed", code=400,
                               message="The current password is not correct.", detail=""), 400
    new = f.get("new_password", "")
    if len(new) < 8 or new != f.get("new_password2", ""):
        return render_template("error.html", title="Password not changed", code=400,
                               message="The new password must be at least 8 characters and match.", detail=""), 400
    db = get_db()
    db.execute("UPDATE users SET password = ? WHERE id = ?", (new, uid))
    db.commit()
    log_action("password.change", "self service")
    return redirect(url_for("profile"))


# -------------------------------------------------------- password reset ---
@app.route("/forgot-password", methods=["GET", "POST"])
def forgot_password():
    if request.method == "POST":
        email = request.form.get("email", "")
        user = q1("SELECT * FROM users WHERE email = ?", (email,))
        if not user:
            # VULN: the answer tells you whether the account exists
            return render_template("forgot_password.html", email=email, error=True,
                                   message="No account uses that email address."), 404
        # VULN: the token is derived from the user id, so it is guessable
        token = "reset-%d" % user["id"]
        db = get_db()
        db.execute("INSERT INTO password_resets (user_id, token, created_at, used) VALUES (?,?,?,0)",
                   (user["id"], token, now()))
        db.commit()
        log_action("password.reset.request", email)
        return render_template("forgot_password.html", email=email,
                               message="Account found. Use the link below.",
                               link=url_for("reset_password", token=token))
    return render_template("forgot_password.html", email="")


@app.route("/reset-password", methods=["GET", "POST"])
def reset_password():
    token = request.args.get("token") or request.form.get("token", "")
    if request.method == "POST":
        # VULN: no expiry, no single-use check, and the token is interpolated into the SQL
        row = q1("SELECT * FROM password_resets WHERE token = '%s'" % token)
        if not row:
            return render_template("reset_password.html", token=token, error=True,
                                   message="That reset link is not valid."), 400
        new = request.form.get("new_password", "")
        if len(new) < 8 or new != request.form.get("new_password2", ""):
            return render_template("reset_password.html", token=token, error=True,
                                   message="Use at least 8 characters and make both fields match."), 400
        db = get_db()
        db.execute("UPDATE users SET password = ? WHERE id = ?", (new, row["user_id"]))
        db.commit()
        log_action("password.reset", "user %d" % row["user_id"])
        return render_template("reset_password.html", token=token, done=True,
                               message="Password changed. You can sign in with it now.")
    return render_template("reset_password.html", token=token)


# ------------------------------------------------------------------- staff ---
@app.route("/staff")
@login_required  # VULN: no role check - any signed-in customer can open the staff console
def staff_home():
    customers = q1("SELECT COUNT(*) AS c FROM users WHERE role = 'customer'")["c"]
    accounts = q("SELECT a.*, u.full_name FROM accounts a JOIN users u ON u.id = a.user_id ORDER BY a.id")
    frozen = q1("SELECT COUNT(*) AS c FROM accounts WHERE status != 'active'")["c"]
    today = datetime.date.today().isoformat()
    tx_today = q1("SELECT COUNT(*) AS c FROM transactions WHERE ts >= ?", (today,))["c"]
    tx_total = q1("SELECT COUNT(*) AS c FROM transactions")["c"]
    top = q1("SELECT a.balance, u.full_name FROM accounts a JOIN users u ON u.id = a.user_id"
             " ORDER BY a.balance DESC LIMIT 1")
    cities = [r["city"] for r in q("SELECT DISTINCT city FROM users WHERE role = 'customer' ORDER BY city")]
    audit = q("SELECT * FROM audit_log ORDER BY id DESC LIMIT 12")
    return render_template("staff.html", total=sum(a["balance"] for a in accounts),
                           n_accounts=len(accounts), n_customers=customers, n_frozen=frozen,
                           tx_today=tx_today, tx_total=tx_total,
                           top_balance=top["balance"] if top else 0,
                           top_holder=top["full_name"] if top else "-",
                           cities=cities, audit=audit, staff_name=session.get("name", ""))


@app.route("/staff/search")
@login_required  # VULN: no role check
def staff_search():
    term = request.args.get("q", "")
    # VULN: second SQL injection point
    sql = ("SELECT u.id, u.full_name, u.email, u.national_id, u.city, a.account_number, a.balance"
           " FROM users u LEFT JOIN accounts a ON a.user_id = u.id"
           " WHERE u.role = 'customer' AND (u.full_name LIKE '%%%s%%' OR u.email LIKE '%%%s%%'"
           " OR u.national_id LIKE '%%%s%%') ORDER BY u.full_name, a.id" % (term, term, term))
    try:
        rows = q(sql)
    except sqlite3.Error as exc:
        return render_template("error.html", title="Search error", code=500,
                               message=str(exc), detail=sql), 500
    return render_template("staff_search.html", term=term, rows=rows)


@app.route("/staff/customer/<int:user_id>")
@login_required  # VULN: no role check, and any id works
def staff_customer(user_id):
    customer = q1("SELECT * FROM users WHERE id = %d" % user_id)
    if not customer:
        abort(404)
    accounts = q("SELECT * FROM accounts WHERE user_id = %d ORDER BY id" % user_id)
    txs = q("SELECT t.*, a.account_number FROM transactions t JOIN accounts a ON a.id = t.account_id"
            " WHERE a.user_id = %d ORDER BY t.ts DESC LIMIT 20" % user_id)
    tx_count = q1("SELECT COUNT(*) AS c FROM transactions t JOIN accounts a ON a.id = t.account_id"
                  " WHERE a.user_id = %d" % user_id)["c"]
    return render_template("customer.html", customer=customer, accounts=accounts, txs=txs,
                           tx_count=tx_count, total=sum(a["balance"] for a in accounts))


@app.route("/staff/freeze/<int:account_id>", methods=["POST"])
@login_required  # VULN: no role check and no CSRF token on a state-changing POST
def staff_freeze(account_id):
    db = get_db()
    acc = q1("SELECT status FROM accounts WHERE id = ?", (account_id,))
    if not acc:
        abort(404)
    new = "active" if acc["status"] != "active" else "frozen"
    db.execute("UPDATE accounts SET status = ? WHERE id = ?", (new, account_id))
    db.commit()
    log_action("account.%s" % new, "account %d" % account_id)
    return jsonify({"ok": True, "status": new})


@app.route("/staff/audit")
@login_required  # VULN: no role check
def staff_audit():
    rows = q("SELECT * FROM audit_log ORDER BY id DESC LIMIT 200")
    return render_template("audit.html", rows=rows)


# -------------------------------------------------------------- JSON APIs ---
def add_months(day, n):
    month = day.month - 1 + n
    year = day.year + month // 12
    month = month % 12 + 1
    return day.replace(year=year, month=month, day=1)


@app.route("/api/summary")
@login_required
def api_summary():
    uid = session["uid"]
    accounts = q("SELECT * FROM accounts WHERE user_id = ? ORDER BY id", (uid,))
    cutoff = (datetime.datetime.now() - datetime.timedelta(days=30)).isoformat(timespec="seconds")
    window = q1("SELECT COALESCE(SUM(CASE WHEN t.direction='credit' THEN t.amount END),0) AS income,"
                " COALESCE(SUM(CASE WHEN t.direction='debit' THEN t.amount END),0) AS spending"
                " FROM transactions t JOIN accounts a ON a.id = t.account_id"
                " WHERE a.user_id = ? AND t.ts >= ?", (uid, cutoff))

    today = datetime.date.today()
    first = today.replace(day=1)
    series = []
    for i in range(5, -1, -1):
        start = add_months(first, -i)
        end = add_months(first, -i + 1) - datetime.timedelta(days=1)
        end_ts = end.isoformat() + "T23:59:59"
        total = 0.0
        for acc in accounts:
            row = q1("SELECT balance_after FROM transactions WHERE account_id = ? AND ts <= ?"
                     " ORDER BY ts DESC LIMIT 1", (acc["id"], end_ts))
            total += row["balance_after"] if row else 0.0
        series.append({"date": end.isoformat(), "balance": round(total, 2)})

    since = (today - datetime.timedelta(days=90)).isoformat()
    cats = q("SELECT COALESCE(category,'Other') AS category, ROUND(SUM(amount),2) AS amount"
             " FROM transactions t JOIN accounts a ON a.id = t.account_id"
             " WHERE a.user_id = ? AND t.direction = 'debit' AND t.ts >= ?"
             " GROUP BY 1 ORDER BY amount DESC LIMIT 8", (uid, since))

    flows = q("SELECT substr(t.ts,1,7) AS month,"
              " ROUND(SUM(CASE WHEN t.direction='credit' THEN t.amount ELSE 0 END),2) AS income,"
              " ROUND(SUM(CASE WHEN t.direction='debit' THEN t.amount ELSE 0 END),2) AS spending"
              " FROM transactions t JOIN accounts a ON a.id = t.account_id"
              " WHERE a.user_id = ? AND t.ts >= ? GROUP BY 1 ORDER BY 1",
              (uid, add_months(first, -5).isoformat()))

    unread = q1("SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0", (uid,))["c"]
    return jsonify({
        "total_balance": round(sum(a["balance"] for a in accounts), 2),
        "income_30d": round(window["income"] or 0, 2),
        "spending_30d": round(window["spending"] or 0, 2),
        "balance_series": series,
        "by_category": rows_to_dicts(cats),
        "income_spending": rows_to_dicts(flows),
        "accounts": len(accounts),
        "savings": round(sum(a["balance"] for a in accounts if a["kind"] == "savings"), 2),
        "unread": unread,
    })


@app.route("/api/accounts")
@login_required
def api_accounts():
    rows = q("SELECT * FROM accounts WHERE user_id = ? ORDER BY id", (session["uid"],))
    return jsonify([{
        "id": a["id"], "number": a["account_number"], "type": a["kind"], "label": a["label"],
        "balance": round(a["balance"], 2), "status": a["status"], "currency": a["currency"],
    } for a in rows])


@app.route("/api/accounts/<int:account_id>/transactions")
@login_required
def api_account_transactions(account_id):
    # VULN: IDOR - any account id returns that account's transactions
    acc = q1("SELECT * FROM accounts WHERE id = %d" % account_id)
    if not acc:
        return jsonify({"error": "Account not found"}), 404
    frm = request.args.get("from", "")
    to = request.args.get("to", "")
    low = request.args.get("min") or None
    high = request.args.get("max") or None
    term = request.args.get("q", "")
    page = clamp_int(request.args.get("page"), 1)
    per = clamp_int(request.args.get("per"), 10, 1, 100)
    rows, total, sum_in, sum_out, pages = statement_rows(account_id, frm, to, low, high, term, page, per)
    return jsonify({
        "rows": [{
            "id": t["id"], "ts": t["ts"], "date": t["ts"][:10], "counterparty": t["counterparty"],
            "note": t["note"], "amount": round(t["amount"], 2), "balance_after": t["balance_after"],
            "reference": t["reference"], "category": t["category"], "channel": t["channel"],
            "direction": t["direction"], "account_number": acc["account_number"],
        } for t in rows],
        "page": page, "pages": pages, "total": total,
        "sum_in": round(sum_in, 2), "sum_out": round(sum_out, 2),
        "account": {"id": acc["id"], "number": acc["account_number"], "balance": acc["balance"],
                    "status": acc["status"], "label": acc["label"]},
    })


CUSTOMER_SORTS = {"name": "name", "city": "city", "accounts": "accounts",
                  "balance": "balance", "total": "balance"}


@app.route("/api/customers")
@login_required  # VULN: no role check - a customer can list every customer
def api_customers():
    term = request.args.get("q", "")
    city = request.args.get("city", "")
    sort = request.args.get("sort", "name")
    direction = request.args.get("dir", "asc")
    page = clamp_int(request.args.get("page"), 1)
    per = clamp_int(request.args.get("per"), 8, 1, 100)

    # VULN: search term, sort column and direction are all concatenated into the SQL
    where = ("u.role = 'customer' AND (u.full_name LIKE '%%%s%%' OR u.email LIKE '%%%s%%'"
             " OR u.national_id LIKE '%%%s%%')" % (term, term, term))
    if city:
        where += " AND u.city = '%s'" % city
    column = CUSTOMER_SORTS.get(sort, sort)
    order = "%s %s" % (column, "DESC" if direction.lower() == "desc" else "ASC")

    base = ("SELECT u.id, u.full_name AS name, u.email, u.national_id, u.city,"
            " (SELECT COUNT(*) FROM accounts a WHERE a.user_id = u.id) AS accounts,"
            " ROUND((SELECT COALESCE(SUM(a.balance),0) FROM accounts a WHERE a.user_id = u.id),2) AS balance,"
            " (SELECT CASE WHEN MIN(a.status) = 'active' THEN 'active' ELSE 'frozen' END"
            "  FROM accounts a WHERE a.user_id = u.id) AS status"
            " FROM users u WHERE " + where)
    try:
        total = q1("SELECT COUNT(*) AS c FROM users u WHERE " + where)["c"]
        rows = q("SELECT * FROM (" + base + ") ORDER BY " + order +
                 " LIMIT %d OFFSET %d" % (per, (page - 1) * per))
    except sqlite3.Error as exc:
        return jsonify({"error": str(exc), "rows": [], "page": page, "pages": 1, "total": 0}), 500
    return jsonify({"rows": rows_to_dicts(rows), "page": page,
                    "pages": max(1, (total + per - 1) // per), "total": total})


@app.route("/api/staff/transactions")
@login_required  # VULN: no role check
def api_staff_transactions():
    term = request.args.get("q", "")
    sort = request.args.get("sort", "ts")
    direction = request.args.get("dir", "desc")
    page = clamp_int(request.args.get("page"), 1)
    per = clamp_int(request.args.get("per"), 10, 1, 100)
    columns = {"ts": "ts", "amount": "amount", "counterparty": "counterparty"}
    column = columns.get(sort, sort)
    # VULN: concatenated search and sort
    where = "1=1"
    if term:
        where = ("(t.counterparty LIKE '%%%s%%' OR t.category LIKE '%%%s%%' OR a.account_number LIKE '%%%s%%')"
                 % (term, term, term))
    base = ("SELECT t.*, a.account_number, u.full_name FROM transactions t"
            " JOIN accounts a ON a.id = t.account_id JOIN users u ON u.id = a.user_id WHERE " + where)
    try:
        total = q1("SELECT COUNT(*) AS c FROM transactions t JOIN accounts a ON a.id = t.account_id"
                   " WHERE " + where)["c"]
        rows = q("SELECT * FROM (" + base + ") ORDER BY " + column + " " +
                 ("DESC" if direction.lower() == "desc" else "ASC") +
                 " LIMIT %d OFFSET %d" % (per, (page - 1) * per))
    except sqlite3.Error as exc:
        return jsonify({"error": str(exc), "rows": [], "page": page, "pages": 1, "total": 0}), 500
    return jsonify({"rows": [{
        "id": t["id"], "ts": t["ts"], "date": t["ts"][:10], "counterparty": t["counterparty"],
        "note": t["note"], "amount": round(t["amount"], 2), "balance_after": t["balance_after"],
        "category": t["category"], "channel": t["channel"], "direction": t["direction"],
        "account_number": t["account_number"], "customer": t["full_name"],
        "reference": t["reference"],
    } for t in rows], "page": page, "pages": max(1, (total + per - 1) // per), "total": total})


@app.route("/api/staff/customer/<int:user_id>")
@login_required  # VULN: no role check - any signed-in user can read any customer
def api_staff_customer(user_id):
    customer = q1("SELECT * FROM users WHERE id = %d" % user_id)
    if not customer:
        return jsonify({"error": "Customer not found"}), 404
    accounts = q("SELECT * FROM accounts WHERE user_id = %d ORDER BY id" % user_id)
    cards = q("SELECT * FROM cards WHERE user_id = %d ORDER BY id" % user_id)
    txs = q("SELECT t.*, a.account_number FROM transactions t JOIN accounts a ON a.id = t.account_id"
            " WHERE a.user_id = %d ORDER BY t.ts DESC LIMIT 12" % user_id)
    return jsonify({
        "customer": {"id": customer["id"], "name": customer["full_name"],
                     "full_name": customer["full_name"],
                     "status": "active" if any(a["status"] == "active" for a in accounts) else "frozen",
                     "email": customer["email"],
                     "national_id": customer["national_id"], "phone": customer["phone"],
                     "city": customer["city"], "address": customer["address"],
                     "employer": customer["employer"], "branch": customer["branch"],
                     "created_at": customer["created_at"]},
        "accounts": [{"id": a["id"], "number": a["account_number"], "type": a["kind"],
                      "label": a["label"], "balance": round(a["balance"], 2), "status": a["status"]}
                     for a in accounts],
        "cards": [{"id": c["id"], "brand": c["brand"], "kind": c["kind"], "last4": c["last4"],
                   "type": c["kind"], "masked": "•••• %s" % c["last4"],
                   "status": c["status"]} for c in cards],
        "transactions": [{"id": t["id"], "ts": t["ts"], "date": t["ts"][:10],
                          "counterparty": t["counterparty"], "note": t["note"],
                          "amount": round(t["amount"], 2), "direction": t["direction"],
                          "category": t["category"], "balance_after": t["balance_after"],
                          "account_number": t["account_number"]} for t in txs],
        "total": round(sum(a["balance"] for a in accounts), 2),
    })


@app.route("/api/beneficiaries", methods=["GET", "POST"])
@login_required
def api_beneficiaries():
    db = get_db()
    if request.method == "POST":
        body = request.get_json(silent=True) or request.form
        name = (body.get("name") or "").strip()
        number = (body.get("account_number") or "").strip()
        bank = (body.get("bank") or "Nile Delta Bank").strip()
        nickname = (body.get("nickname") or "").strip()
        if not name or not number:
            return jsonify({"error": "A name and an account number are required."}), 400
        cur = db.execute("INSERT INTO beneficiaries (user_id, name, bank, account_number, nickname,"
                         " created_at) VALUES (?,?,?,?,?,?)",
                         (session["uid"], name, bank, number, nickname, now()))
        db.commit()
        log_action("beneficiary.add", name)
        row = q1("SELECT * FROM beneficiaries WHERE id = ?", (cur.lastrowid,))
        return jsonify({"ok": True, "beneficiary": dict(row)}), 201
    rows = q("SELECT * FROM beneficiaries WHERE user_id = ? ORDER BY name", (session["uid"],))
    return jsonify([dict(r) for r in rows])


@app.route("/api/beneficiaries/<int:beneficiary_id>/delete", methods=["POST"])
@login_required
def api_beneficiary_delete(beneficiary_id):
    db = get_db()
    # VULN: no ownership check on the beneficiary id
    row = q1("SELECT * FROM beneficiaries WHERE id = %d" % beneficiary_id)
    if not row:
        return jsonify({"error": "Beneficiary not found"}), 404
    db.execute("DELETE FROM beneficiaries WHERE id = ?", (beneficiary_id,))
    db.commit()
    log_action("beneficiary.delete", row["name"])
    return jsonify({"ok": True})


@app.route("/api/notifications")
@login_required
def api_notifications():
    only_unread = request.args.get("filter") == "unread"
    sql = "SELECT * FROM notifications WHERE user_id = ?"
    if only_unread:
        sql += " AND read = 0"
    rows = q(sql + " ORDER BY ts DESC LIMIT 100", (session["uid"],))
    unread = q1("SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0",
                (session["uid"],))["c"]
    return jsonify({"items": rows_to_dicts(rows), "unread": unread})


@app.route("/api/notifications/read", methods=["POST"])
@login_required
def api_notifications_read():
    body = request.get_json(silent=True) or {}
    db = get_db()
    if body.get("all"):
        db.execute("UPDATE notifications SET read = 1 WHERE user_id = ?", (session["uid"],))
    else:
        db.execute("UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?",
                   (body.get("id"), session["uid"]))
    db.commit()
    return jsonify({"ok": True})


@app.route("/api/preferences", methods=["POST"])
@login_required
def api_preferences():
    body = request.get_json(silent=True) or {}
    uid = session["uid"]
    row = q1("SELECT preferences FROM users WHERE id = ?", (uid,))
    try:
        prefs = json.loads((row["preferences"] if row else "") or "{}")
    except ValueError:
        prefs = {}
    for key in ("email_alerts", "sms_alerts", "marketing"):
        if key in body:
            prefs[key] = 1 if body[key] else 0
    if "language" in body:
        prefs["language"] = str(body["language"])[:5]
    db = get_db()
    db.execute("UPDATE users SET preferences = ? WHERE id = ?", (json.dumps(prefs), uid))
    db.commit()
    return jsonify({"ok": True, "preferences": prefs})


@app.route("/api/transfer", methods=["POST"])
@login_required
def api_transfer():
    body = request.get_json(silent=True) or request.form
    result = do_transfer(body)
    if result["error"]:
        return jsonify({"ok": False, "error": result["error"]}), result["code"]
    data = result["data"]
    return jsonify({"ok": True, "reference": data["reference"], "amount": data["amount"],
                    "balance": data["balance"], "when": data["when"],
                    "to": {"name": data["dst"]["full_name"], "number": data["dst"]["account_number"]},
                    "from": {"label": data["src"]["label"], "number": data["src"]["account_number"]}})


# ------------------------------------------------- staff list pages (admin) ---
@app.route("/admin")
@login_required  # VULN: no role check - any signed-in customer reaches the admin area
def admin_index():
    staff = q("SELECT * FROM users WHERE role != 'customer' ORDER BY id")
    return render_template("admin/dashboard.html", staff=staff)


@app.route("/admin/staff/create", methods=["POST"])
@login_required  # VULN: no role check and no CSRF token
def admin_staff_create():
    f = request.form
    db = get_db()
    # VULN: role and password come straight from the form, concatenated into the SQL
    sql = ("INSERT INTO users (full_name, email, password, role, city, created_at)"
           " VALUES ('%s','%s','%s','%s','%s','%s')"
           % (f.get("full_name", ""), f.get("email", ""), f.get("password", ""),
              f.get("role") or "staff", f.get("city", ""), now()))
    try:
        db.execute(sql)
        db.commit()
    except sqlite3.Error as exc:
        return render_template("error.html", title="Could not create the account", code=500,
                               message=str(exc), detail=sql), 500
    log_action("staff.create", f.get("email", ""))
    return redirect(url_for("admin_index"))


@app.route("/admin/staff/<int:user_id>/delete", methods=["POST"])
@login_required  # VULN: any signed-in user, any id, no CSRF token
def admin_staff_delete(user_id):
    db = get_db()
    db.execute("DELETE FROM users WHERE id = %d" % user_id)
    db.commit()
    log_action("staff.delete", "user %d" % user_id)
    return redirect(url_for("admin_index"))


@app.route("/admin/customers")
@login_required  # VULN: no role check
def admin_customers():
    # VULN: the search term is reflected into the page unescaped
    return render_template("admin/customers.html", q=request.args.get("q", ""))


@app.route("/admin/accounts")
@login_required  # VULN: no role check
def admin_accounts():
    return render_template("admin/accounts.html")


@app.route("/api/staff/freeze/<int:account_id>", methods=["POST"])
@login_required  # VULN: no role check and no CSRF token
def api_staff_freeze(account_id):
    db = get_db()
    acc = q1("SELECT status FROM accounts WHERE id = ?", (account_id,))
    if not acc:
        return jsonify({"error": "Account not found"}), 404
    new = "active" if acc["status"] != "active" else "frozen"
    db.execute("UPDATE accounts SET status = ? WHERE id = ?", (new, account_id))
    db.commit()
    log_action("account.%s" % new, "account %d" % account_id)
    return jsonify({"ok": True, "status": new})


@app.route("/api/staff/accounts")
@login_required  # VULN: no role check
def api_staff_accounts():
    rows = q("SELECT a.*, u.full_name AS owner FROM accounts a JOIN users u ON u.id = a.user_id"
             " ORDER BY a.id")
    return jsonify([{
        "id": a["id"], "number": a["account_number"], "type": a["kind"], "label": a["label"],
        "balance": round(a["balance"], 2), "status": a["status"], "currency": a["currency"],
        "owner": a["owner"], "owner_id": a["user_id"],
    } for a in rows])


# ------------------------------------------------------------------ errors ---
@app.errorhandler(404)
def not_found(exc):
    return render_template("error.html", title="Not found", code=404,
                           message="Page not found.", detail=""), 404


@app.errorhandler(500)
def server_error(exc):
    return render_template("error.html", title="Something went wrong", code=500,
                           message="The request could not be completed.", detail=""), 500


if __name__ == "__main__":
    # VULN: debug mode on by default - the Werkzeug console is reachable on an error
    app.run(host=os.environ.get("NDB_HOST", "0.0.0.0"), port=int(os.environ.get("PORT", "5000")),
            debug=os.environ.get("NDB_DEBUG", "1") == "1")
