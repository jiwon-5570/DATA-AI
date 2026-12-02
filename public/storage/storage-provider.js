export class StorageError extends Error {
  constructor(code,message,status=0) {super(message);this.code=code;this.status=status;}
}

// Providers expose account status and versioned object I/O. State remains readable from the synchronous local cache.
export const officialDriveTypes=['csv','tsv','xlsx','json','geojson','xml','txt','pdf','docx'];
export const tabularDriveTypes=['csv','tsv','json','geojson','xml'];
export const maxFileBytes=100*1024*1024;
export const hashBytes=async buffer=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');

export function normalizedFileName(name) {
  const clean=String(name??'').trim();
  if(!clean||clean.length>180||/[\\/\u0000-\u001f\u007f]/.test(clean)||!officialDriveTypes.includes(clean.split('.').at(-1).toLowerCase()))
    throw new StorageError('invalid','지원 형식과 파일명을 확인해 주세요.');
  return clean;
}
