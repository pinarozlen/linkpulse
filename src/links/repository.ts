import type pg from 'pg';

export interface Link {
  code: string;
  url: string;
  createdAt: Date;
}

export interface LinkRepository {
  /** Returns null when the code is already taken. */
  insert(code: string, url: string): Promise<Link | null>;
  findByCode(code: string): Promise<Link | null>;
}

const LINK_COLUMNS = 'code, url, created_at AS "createdAt"';

export function createLinkRepository(pool: pg.Pool): LinkRepository {
  return {
    async insert(code, url) {
      const { rows } = await pool.query<Link>(
        `INSERT INTO links (code, url) VALUES ($1, $2)
         ON CONFLICT (code) DO NOTHING
         RETURNING ${LINK_COLUMNS}`,
        [code, url],
      );
      return rows[0] ?? null;
    },

    async findByCode(code) {
      const { rows } = await pool.query<Link>(`SELECT ${LINK_COLUMNS} FROM links WHERE code = $1`, [
        code,
      ]);
      return rows[0] ?? null;
    },
  };
}
