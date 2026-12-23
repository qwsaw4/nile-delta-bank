CREATE TABLE users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name   TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE,
    password    TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'customer',
    national_id TEXT,
    phone       TEXT,
    city        TEXT,
    address     TEXT,
    dob         TEXT,
    branch      TEXT,
    title       TEXT,
    employer    TEXT,
    preferences TEXT,
    created_at  TEXT
);

CREATE TABLE accounts (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    account_number TEXT NOT NULL UNIQUE,
    user_id        INTEGER NOT NULL REFERENCES users(id),
    kind           TEXT NOT NULL DEFAULT 'current',
    label          TEXT,
    currency       TEXT NOT NULL DEFAULT 'EGP',
    balance        REAL NOT NULL DEFAULT 0,
    status         TEXT NOT NULL DEFAULT 'active',
    opened_at      TEXT
);

CREATE TABLE transactions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id    INTEGER NOT NULL REFERENCES accounts(id),
    ts            TEXT NOT NULL,
    amount        REAL NOT NULL,
    direction     TEXT NOT NULL,
    category      TEXT,
    counterparty  TEXT,
    note          TEXT,
    channel       TEXT,
    reference     TEXT,
    balance_after REAL
);

CREATE TABLE cards (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id),
    account_id   INTEGER NOT NULL REFERENCES accounts(id),
    kind         TEXT NOT NULL,
    brand        TEXT NOT NULL,
    last4        TEXT NOT NULL,
    holder       TEXT NOT NULL,
    exp_month    INTEGER NOT NULL,
    exp_year     INTEGER NOT NULL,
    status       TEXT NOT NULL DEFAULT 'active',
    monthly_limit REAL NOT NULL DEFAULT 0,
    spent_month  REAL NOT NULL DEFAULT 0
);

CREATE TABLE beneficiaries (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL REFERENCES users(id),
    name           TEXT NOT NULL,
    bank           TEXT NOT NULL,
    account_number TEXT NOT NULL,
    nickname       TEXT,
    created_at     TEXT
);

CREATE TABLE notifications (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    ts      TEXT NOT NULL,
    kind    TEXT NOT NULL,
    title   TEXT NOT NULL,
    body    TEXT,
    read    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE password_resets (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id),
    token      TEXT NOT NULL,
    created_at TEXT NOT NULL,
    used       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE audit_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ts         TEXT,
    user_email TEXT,
    action     TEXT,
    detail     TEXT,
    ip         TEXT
);

CREATE INDEX idx_accounts_user ON accounts(user_id);
CREATE INDEX idx_tx_account ON transactions(account_id);
CREATE INDEX idx_tx_ts ON transactions(ts);
CREATE INDEX idx_cards_user ON cards(user_id);
CREATE INDEX idx_ben_user ON beneficiaries(user_id);
CREATE INDEX idx_notif_user ON notifications(user_id);
