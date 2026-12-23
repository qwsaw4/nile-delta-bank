"""Seed the Nile Delta Bank database with realistic demo data.

Called by run.py on first start, or directly:  python3 init_db.py
The dataset is fixed (seeded RNG), so every fresh copy looks the same.
"""
import datetime
import json
import os
import random
import sqlite3

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SCHEMA = os.path.join(BASE_DIR, "schema.sql")
DEFAULT_DB = os.path.join(BASE_DIR, "bank.db")

CUSTOMERS = [
    ("Abdullah Mohamed", "a.mohamed@example.com", "Customer@2026", "Tanta", "30101011234567", "+201030162567", "12 El-Geish Street, Tanta", "Delta Systems"),
    ("Mona Adel", "m.adel@example.com", "Mona@2026", "Cairo", "29804150101234", "+201004455661", "8 Road 9, Maadi, Cairo", "Nile Textiles"),
    ("Khaled Ibrahim", "k.ibrahim@example.com", "Khaled@2026", "Alexandria", "29511120202345", "+201122334455", "22 Corniche Road, Alexandria", "Alexandria Port Authority"),
    ("Yasmin Farouk", "y.farouk@example.com", "Yasmin@2026", "Mansoura", "30007230303456", "+201288776655", "5 El-Gomhoria Street, Mansoura", "Mansoura University"),
    ("Ahmed Salah", "a.salah@example.com", "Ahmed@2026", "Giza", "29703140404567", "+201099887766", "31 Pyramids Road, Giza", "Orascom Construction"),
    ("Hoda Mansour", "h.mansour@example.com", "Hoda@2026", "Zagazig", "29906150505678", "+201155443322", "17 El-Shohada Street, Zagazig", "Sharqia Governorate"),
    ("Tarek Nabil", "t.nabil@example.com", "Tarek@2026", "Damanhour", "29609160606789", "+201011223344", "9 El-Nile Street, Damanhour", "Beheira Agriculture Co."),
    ("Salma Adel", "s.adel@example.com", "Salma@2026", "Port Said", "30112270707890", "+201066554433", "44 El-Gomhoria Street, Port Said", "Suez Canal Authority"),
    ("Omar Sherif", "o.sherif@example.com", "Omar@2026", "Ismailia", "29805280808901", "+201222333444", "6 Talat Harb Street, Ismailia", "Ismailia Shipping"),
    ("Nada Ezzat", "n.ezzat@example.com", "Nada@2026", "Aswan", "30008290909012", "+201277889900", "3 Nile Corniche, Aswan", "Aswan Tourism Group"),
    ("Mostafa Kamel", "m.kamel@example.com", "Mostafa@2026", "Luxor", "29511301010123", "+201144556677", "19 Karnak Road, Luxor", "Luxor Heritage Hotels"),
    ("Rania Youssef", "r.youssef@example.com", "Rania@2026", "Suez", "30103311111234", "+201199001122", "27 El-Geish Street, Suez", "Suez Oil Refining"),
]

STAFF = [
    ("Salma Hassan", "s.hassan@niledelta.bank", "Staff@2026", "Tanta", "Tanta Main", "Branch Manager"),
    ("Omar Fathy", "o.fathy@niledelta.bank", "Staff@2026", "Tanta", "Tanta Main", "Operations Officer"),
    ("Nour El-Sayed", "n.el-sayed@niledelta.bank", "Staff@2026", "Mansoura", "Mansoura Branch", "Customer Service"),
]

MERCHANTS = {
    "Groceries": [("Metro Market", 180, 2400), ("Carrefour Maadi", 220, 3100), ("Spinneys Tanta", 150, 1900), ("Seoudi Supermarket", 90, 850)],
    "Dining": [("Cilantro Tanta", 75, 320), ("Beano's", 60, 280), ("Talabat", 110, 640), ("Abou Tarek", 90, 400)],
    "Transport": [("Uber Egypt", 45, 380), ("Careem", 40, 300), ("Cairo Metro", 8, 30), ("Shell Egypt", 350, 1400)],
    "Utilities": [("Egyptian Electricity Holding", 180, 1250), ("Cairo Water Co.", 60, 340), ("Misr Gas", 90, 420), ("Vodafone Egypt", 250, 900)],
    "Rent": [("Talaat Moustafa Group", 4500, 9500)],
    "Shopping": [("Jumia", 250, 3400), ("Amazon Egypt", 300, 4200), ("Noon Egypt", 220, 2800), ("City Stars Mall", 400, 3600)],
    "Health": [("El Ezaby Pharmacy", 80, 900), ("Al-Mokhtabar Labs", 200, 1600), ("Dar Al Fouad Hospital", 600, 4800)],
    "Education": [("Cairo English School", 2500, 6500), ("Nile University", 3200, 8200)],
    "Entertainment": [("VOX Cinemas", 120, 520), ("Gold's Gym Egypt", 600, 1500), ("Spotify", 79, 79)],
    "ATM": [("ATM - Tanta Main Branch", 500, 4000), ("ATM - Cairo Festival City", 500, 4000)],
}

BANKS = ["CIB", "Banque Misr", "QNB Alahli", "National Bank of Egypt", "Alex Bank", "HSBC Egypt"]


def month_start(d):
    return d.replace(day=1)


def add_months(d, n):
    m = d.month - 1 + n
    y = d.year + m // 12
    m = m % 12 + 1
    return d.replace(year=y, month=m, day=1)


def build(db_path=DEFAULT_DB):
    if os.path.exists(db_path):
        os.remove(db_path)
    rng = random.Random(20261223)
    conn = sqlite3.connect(db_path)
    conn.executescript(open(SCHEMA).read())
    today = datetime.date.today()

    def stamp(day, hour=None, minute=None):
        hour = rng.randint(7, 21) if hour is None else hour
        minute = rng.randint(0, 59) if minute is None else minute
        return datetime.datetime(day.year, day.month, day.day, hour, minute).isoformat(timespec="seconds")

    # ---------------------------------------------------------------- users --
    for name, email, password, city, nid, phone, address, employer in CUSTOMERS:
        conn.execute(
            "INSERT INTO users (full_name,email,password,role,national_id,phone,city,address,dob,branch,"
            "title,employer,preferences,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (name, email, password_for(password), "customer", nid, phone, city, address,
             "%04d-%02d-%02d" % (rng.randint(1978, 2001), rng.randint(1, 12), rng.randint(1, 28)),
             "Tanta Main", "Personal banking", employer,
             json.dumps({"language": "en", "email_alerts": 1, "sms_alerts": 1, "marketing": 0}),
             (today - datetime.timedelta(days=rng.randint(400, 1800))).isoformat()))

    for name, email, password, city, branch, title in STAFF:
        conn.execute(
            "INSERT INTO users (full_name,email,password,role,national_id,phone,city,address,dob,branch,"
            "title,employer,preferences,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (name, email, password_for(password), "staff", "29%012d" % rng.randint(0, 10 ** 12 - 1),
             "+2010%08d" % rng.randint(0, 10 ** 8 - 1), city, "Nile Delta Bank, %s" % branch,
             "%04d-%02d-%02d" % (rng.randint(1975, 1995), rng.randint(1, 12), rng.randint(1, 28)),
             branch, title, "Nile Delta Bank", "{}", (today - datetime.timedelta(days=rng.randint(700, 3000))).isoformat()))

    # ------------------------------------------------------------- accounts --
    number = 1001000000
    accounts = []
    for uid in range(1, len(CUSTOMERS) + 1):
        for kind, label, opening in (("current", "Everyday current account", rng.randint(18000, 95000)),
                                     ("savings", "Savings account", rng.randint(40000, 260000))):
            number += rng.randint(3, 41)
            cur = conn.execute(
                "INSERT INTO accounts (account_number,user_id,kind,label,currency,balance,status,opened_at)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (str(number), uid, kind, label, "EGP", float(opening), "active",
                 (today - datetime.timedelta(days=rng.randint(300, 1500))).isoformat()))
            accounts.append((cur.lastrowid, uid, kind, float(opening), str(number)))

    # --------------------------------------------------------- transactions --
    months = [add_months(month_start(today), -i) for i in range(5, -1, -1)]
    for acc_id, uid, kind, opening, _number in accounts:
        employer = CUSTOMERS[uid - 1][7]
        rows = []
        for m_index, m in enumerate(months):
            last_day = 27
            if m.year == today.year and m.month == today.month:
                last_day = max(2, today.day - 1)

            def day():
                return m.replace(day=rng.randint(1, last_day))

            if kind == "current":
                spend = []
                rent_name, rent_lo, rent_hi = MERCHANTS["Rent"][0]
                spend.append((stamp(day(), 8, rng.randint(0, 30)), round(rng.uniform(rent_lo, rent_hi), 2), "debit",
                              "Rent", rent_name, "Standing order", "SO%06d" % rng.randint(0, 999999)))
                for _ in range(rng.randint(6, 9)):
                    category = rng.choice([c for c in MERCHANTS if c != "Rent"])
                    name, lo, hi = rng.choice(MERCHANTS[category])
                    spend.append((stamp(day()), round(rng.uniform(lo, hi), 2), "debit", category, name,
                                  rng.choice(["Card payment", "Online", "POS", "Direct debit"]),
                                  "TX%07d" % rng.randint(0, 9999999)))
                total_out = sum(s[1] for s in spend)
                salary = round(total_out + rng.uniform(400, 3200), 2)
                sweep = round(salary * rng.uniform(0.05, 0.14), 2)
                rows.extend(spend)
                rows.append((stamp(m.replace(day=min(25, last_day)), 9, rng.randint(0, 40)), salary, "credit", "Income",
                             "Monthly salary - %s" % employer, "Payroll", "SAL%06d" % rng.randint(0, 999999)))
                rows.append((stamp(m.replace(day=min(26, last_day)), 10, rng.randint(0, 30)), sweep, "debit", "Transfers",
                             "Standing order to savings account", "Internal", "SO%06d" % rng.randint(0, 999999)))
            else:
                inflow = round(rng.uniform(900, 4200), 2)
                rows.append((stamp(m.replace(day=min(26, last_day)), 10, rng.randint(0, 30)), inflow, "credit", "Transfers",
                             "Standing order from current account", "Internal", "SO%06d" % rng.randint(0, 999999)))
                if m_index % 3 == 2:
                    rows.append((stamp(day(), 11), round(rng.uniform(120, 900), 2), "credit", "Income",
                                 "Interest credit", "Internal", "INT%06d" % rng.randint(0, 999999)))
                if m_index % 4 == 1:
                    rows.append((stamp(day(), 14), round(rng.uniform(1500, 7000), 2), "debit", "Transfers",
                                 "Withdrawal to current account", "Internal", "SO%06d" % rng.randint(0, 999999)))

        rows.sort(key=lambda r: r[0])
        cumulative = 0.0
        lowest = 0.0
        for ts, amount, direction, category, counterparty, channel, reference in rows:
            cumulative += amount if direction == "credit" else -amount
            lowest = min(lowest, cumulative)
        opening = max(opening, 500.0 - lowest)
        balance = opening
        for ts, amount, direction, category, counterparty, channel, reference in rows:
            balance = balance + amount if direction == "credit" else balance - amount
            conn.execute(
                "INSERT INTO transactions (account_id,ts,amount,direction,category,counterparty,note,channel,"
                "reference,balance_after) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (acc_id, ts, round(amount, 2), direction, category, counterparty, "", channel, reference,
                 round(balance, 2)))
        conn.execute("UPDATE accounts SET balance=? WHERE id=?", (round(balance, 2), acc_id))

    # ----------------------------------------------------------------- cards --
    for uid in range(1, len(CUSTOMERS) + 1):
        name = CUSTOMERS[uid - 1][0]
        accs = [a for a in accounts if a[1] == uid]
        for acc_id, _uid, kind, _opening, _num in accs:
            card_kind = "debit" if kind == "current" else "credit"
            conn.execute(
                "INSERT INTO cards (user_id,account_id,kind,brand,last4,holder,exp_month,exp_year,status,"
                "monthly_limit,spent_month) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (uid, acc_id, card_kind, rng.choice(["Visa", "Mastercard"]),
                 "%04d" % rng.randint(1000, 9999), name.upper(),
                 rng.randint(1, 12), rng.randint(2028, 2031), "active",
                 float(rng.choice([15000, 25000, 40000, 60000])), round(rng.uniform(800, 9000), 2)))

    # ---------------------------------------------------------- beneficiaries --
    for uid in range(1, len(CUSTOMERS) + 1):
        # every beneficiary is a real account on the book, so a saved payee can be paid
        others = [a for a in accounts if a[1] != uid]
        for acc_id, owner_id, _kind, _opening, number in rng.sample(others, 4):
            conn.execute(
                "INSERT INTO beneficiaries (user_id,name,bank,account_number,nickname,created_at)"
                " VALUES (?,?,?,?,?,?)",
                (uid, CUSTOMERS[owner_id - 1][0], "Nile Delta Bank", number, "",
                 (today - datetime.timedelta(days=rng.randint(10, 300))).isoformat()))

    # ---------------------------------------------------------- notifications --
    templates = [
        ("credit", "Salary credited", "Your monthly salary was credited to your current account."),
        ("card", "Card payment", "A card payment was made on your Visa debit card."),
        ("security", "New sign-in", "Your account was accessed from a new browser."),
        ("statement", "Statement ready", "Your monthly statement is ready to download."),
        ("transfer", "Transfer received", "You received a transfer through InstaPay."),
        ("security", "Security tip", "Nile Delta Bank never asks for your password by phone or email."),
    ]
    for uid in range(1, len(CUSTOMERS) + 1):
        for i, (kind, title, body) in enumerate(templates):
            when = today - datetime.timedelta(days=i * rng.randint(2, 9) + rng.randint(0, 3))
            conn.execute(
                "INSERT INTO notifications (user_id,ts,kind,title,body,read) VALUES (?,?,?,?,?,?)",
                (uid, stamp(when, rng.randint(8, 20), rng.randint(0, 59)), kind, title, body, 1 if i > 2 else 0))

    # ---------------------------------------------------------------- audit --
    for i in range(40):
        conn.execute("INSERT INTO audit_log (ts,user_email,action,detail,ip) VALUES (?,?,?,?,?)",
                     (stamp(today - datetime.timedelta(days=rng.randint(0, 20))), STAFF[rng.randint(0, 2)][1],
                      rng.choice(["login.success", "customer.view", "account.frozen", "transfer.reviewed"]),
                      "branch terminal", "10.20.%d.%d" % (rng.randint(0, 4), rng.randint(2, 250))))

    conn.commit()
    counts = {t: conn.execute("SELECT COUNT(*) FROM %s" % t).fetchone()[0]
              for t in ("users", "accounts", "transactions", "cards", "beneficiaries", "notifications")}
    conn.close()
    return counts


def password_for(password):
    """Secured build: PBKDF2-SHA256, the format werkzeug checks."""
    import hashlib
    import secrets as _secrets
    salt = _secrets.token_hex(8)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000)
    return "pbkdf2:sha256:600000$%s$%s" % (salt, digest.hex())


if __name__ == "__main__":
    print(build())
