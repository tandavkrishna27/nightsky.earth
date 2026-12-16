// Run once inside the reviewed production container as UID 10001.
// It creates only the analytics aggregate, never a quota checkpoint.
import { constants } from 'node:fs';
import { lstat, open, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DIRECTORY='/state';
const TARGET=DIRECTORY+'/analytics-aggregate.json';
export function initialState(now=new Date()) {
  const instant=now.toISOString();
  return {version:1,trackingSince:instant,updatedAt:instant,toolCalls:0,plans:0,errors:0,tools:{}};
}
export async function initialize(path=TARGET, directory=DIRECTORY) {
  const info=await lstat(directory);
  if(!info.isDirectory()||info.isSymbolicLink()||info.uid!==10001||info.gid!==10001||(info.mode&0o777)!==0o700)throw Error('analytics runtime directory rejected');
  const handle=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try {
    await handle.writeFile(JSON.stringify(initialState()));
    await handle.sync();
  } catch(error) {
    await handle.close();
    await unlink(path).catch(()=>undefined);
    throw error;
  }
  await handle.close();
  const dir=await open(directory,constants.O_RDONLY);
  try { await dir.sync(); } finally { await dir.close(); }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]) {
  initialize().then(()=>console.log('NightSky analytics state initialized.'),()=>{console.error('NightSky analytics state initialization refused.');process.exitCode=1;});
}
