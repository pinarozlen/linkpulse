import { createTestDatabase, migrate } from './database.ts';

export async function setup(): Promise<void> {
  await createTestDatabase();
  await migrate('up');
}
