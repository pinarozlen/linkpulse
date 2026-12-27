import type pg from 'pg';

export interface Link {
  code: string;
  url: string;
  createdAt: Date;
}

export interface LinkRepository {
  insert(code: string, url: string): Promise<Link>;
  findByCode(code: string): Promise<Link | null>;
}

const LINK_COLUMNS = 'code, url, created_at AS "createdAt"';

export function createLinkRepository(pool: pg.Pool): LinkRepository {
  return {
    async insert(code, url) {
      const { rows } = await pool.query<Link>(
        `INSERT INTO links (code, url) VALUES ($1, $2) RETURNING ${LINK_COLUMNS}`,
        [code, url],
      );
      const [link] = rows;
      if (!link) {
        throw new Error('Insert returned no row');
      }
      return link;
    },

    async findByCode(code) {
      const { rows } = await pool.query<Link>(`SELECT ${LINK_COLUMNS} FROM links WHERE code = $1`, [
        code,
      ]);
      return rows[0] ?? null;
    },
  };
}
