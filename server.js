const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const session = require("express-session");
const bodyParser = require("body-parser");
const multer = require("multer");
const fs = require("fs");

const app = express();
const db = new sqlite3.Database("./db.sqlite");

// ===== ensure uploads =====
if (!fs.existsSync("uploads")) fs.mkdirSync("uploads");

// ===== upload =====
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname)
});
const upload = multer({ storage });

// ===== middleware =====
app.use(express.static("public"));
app.use("/uploads", express.static("uploads"));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(session({
  secret: "eoffice-secret",
  resave: false,
  saveUninitialized: true
}));

// ===== root =====
app.get("/", (req, res) => {
  if (req.session.user) return res.redirect("/dashboard.html");
  res.redirect("/login.html");
});

// ===== DB =====
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT,
    password TEXT,
    role TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS surat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nomor TEXT,
    jenis TEXT,
    tujuan TEXT,
    tanggal TEXT,
    isi TEXT,
    file TEXT,
    status TEXT,
    disposisi TEXT,
    ttd TEXT
  )`);

  db.get("SELECT * FROM users WHERE username='admin'", (e, r) => {
    if (!r) {
      db.run("INSERT INTO users VALUES (NULL,'admin','admin','ADMIN')");
      db.run("INSERT INTO users VALUES (NULL,'pimpinan','123','PIMPINAN')");
      db.run("INSERT INTO users VALUES (NULL,'staff','123','STAFF')");
    }
  });
});

// ===== login =====
app.post("/login", (req, res) => {
  const { username, password } = req.body;
  db.get(
    "SELECT * FROM users WHERE username=? AND password=?",
    [username, password],
    (err, row) => {
      if (row) {
        req.session.user = row;
        res.redirect("/dashboard.html");
      } else {
        res.send("Login gagal");
      }
    }
  );
});

// ===== auth =====
function auth(req, res, next) {
  if (!req.session.user) return res.redirect("/login.html");
  next();
}

// ===== tambah surat =====
app.post("/surat", auth, upload.single("file"), (req, res) => {
  const { nomor, jenis, tujuan, tanggal, isi } = req.body;
  const file = req.file ? req.file.filename : "";

  db.run(
    "INSERT INTO surat VALUES (NULL,?,?,?,?,?,?,?,?,?)",
    [nomor, jenis, tujuan, tanggal, isi, file, "MENUNGGU", "", ""]
  );

  res.redirect("/dashboard.html");
});

// ===== data =====
app.get("/data", auth, (req, res) => {
  db.all("SELECT * FROM surat ORDER BY id DESC", (e, rows) => {
    res.json(rows);
  });
});

// ===== statistik =====
app.get("/statistik", auth, (req, res) => {
  db.all("SELECT jenis, COUNT(*) as total FROM surat GROUP BY jenis", (e, rows) => {
    res.json(rows);
  });
});

// ===== disposisi =====
app.post("/disposisi/:id", auth, (req, res) => {
  const { isi } = req.body;
  db.run(
    "UPDATE surat SET status='DIPROSES', disposisi=? WHERE id=?",
    [isi, req.params.id]
  );
  res.redirect("/dashboard.html");
});

// ===== tanda tangan digital (QR sederhana) =====
app.get("/ttd/:id", auth, (req, res) => {
  const kode = "TTD-SAH-" + req.params.id + "-" + Date.now();

  db.run(
    "UPDATE surat SET status='SELESAI', ttd=? WHERE id=?",
    [kode, req.params.id]
  );

  // QR pakai Google Chart (simple)
  const qr = `https://chart.googleapis.com/chart?chs=200x200&cht=qr&chl=${kode}`;

  res.send(`
    <h2>Tanda Tangan Digital</h2>
    <img src="${qr}">
    <p>${kode}</p>
    <a href="/dashboard.html">Kembali</a>
  `);
});

// ===== hapus =====
app.get("/hapus/:id", auth, (req, res) => {
  db.run("DELETE FROM surat WHERE id=?", [req.params.id]);
  res.redirect("/dashboard.html");
});

// ===== logout =====
app.get("/logout", (req, res) => {
  req.session.destroy();
  res.redirect("/login.html");
});

// ===== start =====
app.listen(3000, () => {
  console.log("RUN: http://localhost:3000");
});