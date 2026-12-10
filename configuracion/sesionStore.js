const session = require("express-session");

const UN_DIA = 1000 * 60 * 60 * 24;

// Store de sesiones en PostgreSQL (en Vercel el MemoryStore se pierde entre instancias)
class PgSessionStore extends session.Store {
  constructor(pool) {
    super();
    this.pool = pool;
    this.tabla = null;
  }

  // Crea la tabla una sola vez (promesa memoizada) antes de la primera consulta
  _asegurarTabla() {
    if (!this.tabla) {
      this.tabla = this.pool.query(`
        CREATE TABLE IF NOT EXISTS sesiones (
          sid varchar PRIMARY KEY,
          sess json NOT NULL,
          expira timestamptz NOT NULL
        )
      `).then(() => this.pool.query(
        'CREATE INDEX IF NOT EXISTS sesiones_expira_idx ON sesiones (expira)'
      )).catch((err) => {
        this.tabla = null; // permite reintentar en la próxima consulta
        throw err;
      });
    }
    return this.tabla;
  }

  _expira(sess) {
    const e = sess && sess.cookie && sess.cookie.expires;
    return e ? new Date(e) : new Date(Date.now() + UN_DIA);
  }

  get(sid, cb) {
    this._asegurarTabla()
      .then(() => this.pool.query(
        'SELECT sess FROM sesiones WHERE sid = $1 AND expira > NOW()',
        [sid]
      ))
      .then(({ rows }) => cb(null, rows[0] ? rows[0].sess : null))
      .catch(cb);
  }

  set(sid, sess, cb = () => {}) {
    this._asegurarTabla()
      .then(() => this.pool.query(
        `INSERT INTO sesiones (sid, sess, expira) VALUES ($1, $2, $3)
         ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expira = EXCLUDED.expira`,
        [sid, JSON.stringify(sess), this._expira(sess)]
      ))
      .then(() => {
        // Limpieza oportunista de sesiones vencidas (~1% de los guardados)
        if (Math.random() < 0.01) {
          this.pool.query('DELETE FROM sesiones WHERE expira < NOW()').catch(() => {});
        }
        cb(null);
      })
      .catch(cb);
  }

  destroy(sid, cb = () => {}) {
    this._asegurarTabla()
      .then(() => this.pool.query('DELETE FROM sesiones WHERE sid = $1', [sid]))
      .then(() => cb(null))
      .catch(cb);
  }

  touch(sid, sess, cb = () => {}) {
    this._asegurarTabla()
      .then(() => this.pool.query(
        'UPDATE sesiones SET expira = $2 WHERE sid = $1',
        [sid, this._expira(sess)]
      ))
      .then(() => cb(null))
      .catch(cb);
  }
}

module.exports = PgSessionStore;
