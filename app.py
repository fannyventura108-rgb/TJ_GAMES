import os, sqlite3, secrets, socket
from datetime import datetime, timezone
from functools import wraps
from flask import Flask, request, redirect, url_for, session, jsonify, render_template, flash
from werkzeug.security import generate_password_hash, check_password_hash

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "tj_games.db")
app = Flask(__name__)
app.secret_key = os.environ.get("TJ_SECRET_KEY") or secrets.token_hex(32)

def db():
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con

def init_db():
    con = db()
    con.executescript("""
    CREATE TABLE IF NOT EXISTS admins (
        id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS clients (
        id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS machines (
        id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, machine_id INTEGER NOT NULL,
        started_at TEXT NOT NULL, ended_at TEXT, hourly_rate REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'active', amount REAL,
        paid INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY(client_id) REFERENCES clients(id), FOREIGN KEY(machine_id) REFERENCES machines(id)
    );
    """)
    for i in range(1, 11):
        con.execute("INSERT OR IGNORE INTO machines(name) VALUES(?)", (f"PC {i:02d}",))
    con.execute("INSERT OR IGNORE INTO settings(key,value) VALUES('hourly_rate','5.00')")
    con.commit()
    con.close()

def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("admin_id"):
            return redirect(url_for("login"))
        return fn(*args, **kwargs)
    return wrapper

def money(v):
    return f"R$ {float(v or 0):.2f}".replace(".", ",")

@app.context_processor
def inject_globals():
    return {"money": money}

@app.route("/")
def home():
    con = db()
    setup_needed = con.execute("SELECT COUNT(*) n FROM admins").fetchone()["n"] == 0
    con.close()
    return redirect(url_for("setup" if setup_needed else "login"))

@app.route("/setup", methods=["GET", "POST"])
def setup():
    con = db()
    exists = con.execute("SELECT COUNT(*) n FROM admins").fetchone()["n"] > 0
    if exists:
        con.close()
        return redirect(url_for("login"))
    if request.method == "POST":
        user = request.form.get("username","").strip()
        pw = request.form.get("password","")
        if len(user) < 3 or len(pw) < 10:
            flash("Use um usuário com 3+ caracteres e senha com pelo menos 10 caracteres.")
        else:
            con.execute("INSERT INTO admins(username,password_hash) VALUES(?,?)",
                        (user, generate_password_hash(pw)))
            con.commit()
            con.close()
            return redirect(url_for("login"))
    con.close()
    return render_template("setup.html")

@app.route("/login", methods=["GET","POST"])
def login():
    if request.method == "POST":
        con = db()
        row = con.execute("SELECT * FROM admins WHERE username=?", (request.form.get("username","").strip(),)).fetchone()
        con.close()
        if row and check_password_hash(row["password_hash"], request.form.get("password","")):
            session.clear()
            session["admin_id"] = row["id"]
            session["admin_name"] = row["username"]
            return redirect(url_for("dashboard"))
        flash("Usuário ou senha incorretos.")
    return render_template("login.html")

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))

@app.route("/admin")
@admin_required
def dashboard():
    con = db()
    machines = con.execute("""
      SELECT m.*, s.id session_id, c.display_name client_name, s.started_at, s.hourly_rate
      FROM machines m LEFT JOIN sessions s ON s.machine_id=m.id AND s.status='active'
      LEFT JOIN clients c ON c.id=s.client_id ORDER BY m.id
    """).fetchall()
    clients = con.execute("SELECT id,username,display_name,active FROM clients ORDER BY display_name").fetchall()
    rate = con.execute("SELECT value FROM settings WHERE key='hourly_rate'").fetchone()["value"]
    active_count = con.execute("SELECT COUNT(*) n FROM sessions WHERE status='active'").fetchone()["n"]
    today = datetime.now().date().isoformat()
    revenue = con.execute("SELECT COALESCE(SUM(amount),0) v FROM sessions WHERE date(started_at)=? AND paid=1", (today,)).fetchone()["v"]
    pending = con.execute("SELECT COALESCE(SUM(amount),0) v FROM sessions WHERE status='finished' AND paid=0").fetchone()["v"]
    history = con.execute("""
      SELECT s.*, c.display_name, m.name machine_name FROM sessions s
      JOIN clients c ON c.id=s.client_id JOIN machines m ON m.id=s.machine_id
      ORDER BY s.id DESC LIMIT 12
    """).fetchall()
    con.close()
    return render_template("admin.html", machines=machines, clients=clients, rate=rate,
                           active_count=active_count, revenue=revenue, pending=pending, history=history)

@app.route("/client")
def client_page():
    con = db()
    machines = con.execute("SELECT id,name FROM machines WHERE active=1 ORDER BY id").fetchall()
    con.close()
    return render_template("client.html", machines=machines)

@app.post("/api/client/login")
def client_login():
    data = request.get_json(force=True)
    con = db()
    client = con.execute("SELECT * FROM clients WHERE username=? AND active=1",
                         (data.get("username","").strip(),)).fetchone()
    if not client or not check_password_hash(client["password_hash"], data.get("password","")):
        con.close()
        return jsonify(ok=False, error="Usuário ou senha inválidos."), 401
    machine = con.execute("SELECT * FROM machines WHERE id=? AND active=1", (data.get("machine_id"),)).fetchone()
    if not machine:
        con.close()
        return jsonify(ok=False, error="Máquina inválida."), 400
    occupied = con.execute("SELECT id FROM sessions WHERE machine_id=? AND status='active'", (machine["id"],)).fetchone()
    if occupied:
        con.close()
        return jsonify(ok=False, error="Esta máquina já possui uma sessão ativa."), 409
    client_active = con.execute("SELECT id FROM sessions WHERE client_id=? AND status='active'", (client["id"],)).fetchone()
    if client_active:
        con.close()
        return jsonify(ok=False, error="Este cliente já possui uma sessão ativa."), 409
    rate = float(con.execute("SELECT value FROM settings WHERE key='hourly_rate'").fetchone()["value"])
    started = datetime.now(timezone.utc).isoformat()
    cur = con.execute("INSERT INTO sessions(client_id,machine_id,started_at,hourly_rate) VALUES(?,?,?,?)",
                      (client["id"], machine["id"], started, rate))
    con.commit()
    sid = cur.lastrowid
    con.close()
    session["client_session_id"] = sid
    return jsonify(ok=True, session_id=sid, client=client["display_name"], machine=machine["name"], started_at=started, hourly_rate=rate)

@app.get("/api/client/session")
def client_session():
    sid = session.get("client_session_id")
    if not sid:
        return jsonify(ok=False), 401
    con = db()
    row = con.execute("""
      SELECT s.*, c.display_name, m.name machine_name FROM sessions s
      JOIN clients c ON c.id=s.client_id JOIN machines m ON m.id=s.machine_id
      WHERE s.id=? AND s.status='active'
    """, (sid,)).fetchone()
    con.close()
    if not row:
        session.pop("client_session_id", None)
        return jsonify(ok=False), 404
    return jsonify(ok=True, started_at=row["started_at"], client=row["display_name"],
                   machine=row["machine_name"], hourly_rate=row["hourly_rate"])

@app.post("/api/client/end")
def client_end():
    sid = session.get("client_session_id")
    if not sid:
        return jsonify(ok=False, error="Nenhuma sessão ativa."), 400
    result = finish_session(sid, paid=False)
    session.pop("client_session_id", None)
    return jsonify(ok=True, **result)

def finish_session(sid, paid):
    con = db()
    row = con.execute("SELECT * FROM sessions WHERE id=? AND status='active'", (sid,)).fetchone()
    if not row:
        con.close()
        return {"amount": 0, "error": "Sessão não encontrada."}
    ended = datetime.now(timezone.utc)
    started = datetime.fromisoformat(row["started_at"])
    seconds = max(0, (ended-started).total_seconds())
    amount = round((seconds / 3600) * row["hourly_rate"], 2)
    con.execute("UPDATE sessions SET ended_at=?,status='finished',amount=?,paid=? WHERE id=?",
                (ended.isoformat(), amount, int(paid), sid))
    con.commit()
    con.close()
    return {"amount": amount, "seconds": int(seconds)}

@app.post("/api/admin/client")
@admin_required
def add_client():
    data = request.get_json(force=True)
    username = data.get("username","").strip()
    name = data.get("name","").strip()
    password = data.get("password","")
    if len(username) < 3 or not name or len(password) < 8:
        return jsonify(ok=False,error="Informe nome, usuário (3+ caracteres) e senha (8+ caracteres)."),400
    con=db()
    try:
        con.execute("INSERT INTO clients(username,display_name,password_hash) VALUES(?,?,?)",
                    (username,name,generate_password_hash(password)))
        con.commit()
    except sqlite3.IntegrityError:
        con.close()
        return jsonify(ok=False,error="Este nome de usuário já existe."),409
    con.close()
    return jsonify(ok=True)

@app.post("/api/admin/rate")
@admin_required
def set_rate():
    data=request.get_json(force=True)
    try: rate=float(data.get("rate"))
    except: return jsonify(ok=False,error="Valor inválido."),400
    if rate < 0 or rate > 10000: return jsonify(ok=False,error="Valor fora do limite."),400
    con=db(); con.execute("UPDATE settings SET value=? WHERE key='hourly_rate'",(str(rate),)); con.commit(); con.close()
    return jsonify(ok=True)

@app.post("/api/admin/finish/<int:sid>")
@admin_required
def admin_finish(sid):
    result=finish_session(sid, paid=bool(request.get_json(silent=True) or {}).get("paid",False))
    return jsonify(ok=True,**result)

@app.post("/api/admin/pay/<int:sid>")
@admin_required
def mark_paid(sid):
    con = db()
    row = con.execute("SELECT id,status FROM sessions WHERE id=?", (sid,)).fetchone()
    if not row or row["status"] != "finished":
        con.close()
        return jsonify(ok=False, error="Só é possível dar baixa em uma sessão encerrada."), 400
    con.execute("UPDATE sessions SET paid=1 WHERE id=?", (sid,))
    con.commit()
    con.close()
    return jsonify(ok=True)

@app.post("/api/admin/toggle-machine/<int:mid>")
@admin_required
def toggle_machine(mid):
    con=db()
    row=con.execute("SELECT active FROM machines WHERE id=?",(mid,)).fetchone()
    if not row: con.close(); return jsonify(ok=False,error="Máquina não encontrada."),404
    con.execute("UPDATE machines SET active=? WHERE id=?",(0 if row["active"] else 1,mid))
    con.commit(); con.close()
    return jsonify(ok=True)

@app.get("/api/admin/summary")
@admin_required
def summary():
    con=db()
    rows=con.execute("""
      SELECT m.id,m.name,m.active,s.id session_id,s.started_at,c.display_name
      FROM machines m LEFT JOIN sessions s ON s.machine_id=m.id AND s.status='active'
      LEFT JOIN clients c ON c.id=s.client_id ORDER BY m.id
    """).fetchall()
    con.close()
    return jsonify(ok=True,machines=[dict(r) for r in rows])

if __name__ == "__main__":
    init_db()
    host = "0.0.0.0"
    print("\\nTJ GAMES CONTROL - servidor local")
    print("Acesse neste PC: http://127.0.0.1:5000")
    print("Nos clientes: http://IP-DO-SERVIDOR:5000/client")
    app.run(host=host, port=5000, debug=False)
