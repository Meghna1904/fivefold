import { createApi } from './auth-api.mjs';
import { createSqliteStorage } from './sqlite-storage.mjs';

export function createLocalApi(database){
  return createApi(createSqliteStorage(database));
}
