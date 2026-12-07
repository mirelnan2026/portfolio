import { connectToPostgres, type PostgresConnection } from "@mirelnan/db";

/**
 * Opens the database the evaluations read, and checks it is the read-only role: an evaluation never runs with a URL
 * that could change the data. The connection is closed if the check fails.
 */
export async function connectAsReader(url: string | undefined): Promise<PostgresConnection> {
  if (!url) {
    throw new Error(
      "DATABASE_URL is missing: use the read-only portfolio_reader URL in apps/web/.env.local",
    );
  }
  const connection = connectToPostgres(url);
  try {
    const { rows } = await connection.pool.query<{ current_user: string }>("select current_user");
    const role = rows[0]?.current_user;
    if (role !== "portfolio_reader") {
      throw new Error(`The evaluations must run as portfolio_reader, not as "${String(role)}"`);
    }
    return connection;
  } catch (error) {
    await connection.close();
    throw error;
  }
}
