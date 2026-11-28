import { eq } from "drizzle-orm";
import type { PersonLocationRepository } from "../../../application/ports/out/person-location-repository.js";
import type { LonLat } from "../../../domain/geo.js";
import type { Db } from "./client.js";
import { registeredPeople } from "./schema.js";

export class PostgresPersonLocationRepository implements PersonLocationRepository {
  constructor(private readonly db: Db) {}
  async findLocation(personId: string): Promise<LonLat | null> {
    const [row] = await this.db.select({ lng: registeredPeople.lng, lat: registeredPeople.lat })
      .from(registeredPeople).where(eq(registeredPeople.id, personId));
    return row ? [row.lng, row.lat] : null;
  }
}
