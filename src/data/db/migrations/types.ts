/**
 * One step of the local schema. `version` is the value `PRAGMA user_version` takes once it is
 * applied: migrations are numbered 1, 2, 3… without gaps, and an applied migration never changes
 * (add a new one instead). The same migrations run on iPhone, Android and the web.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}
