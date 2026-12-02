import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

export function loadServerEnv(){
  // Node preserves variables already set by the hosting environment.
  for(const file of ['.env.local','.env']){
    if(existsSync(file)) loadEnvFile(file);
  }
}
