export interface CleanupPolicy {makeRoom:boolean;maxAgeSeconds:number|null;deletionMode?:'trash'|'permanent'}
export interface CleanupDrive {
 root():Promise<string|null>;
 metadata(id:string):Promise<any>;
 json<T=any>(url:string,options?:RequestInit):Promise<T>;
 request(url:string,options?:RequestInit):Promise<Response>;
 list(query:string):Promise<any[]>;
 cleanupMessage(id:string):Promise<unknown>;
 invalidateUsage():void;
}
export function cleanupPolicy(properties?:Record<string,string>):CleanupPolicy;
export function saveCleanupPolicy(drive:CleanupDrive,policy:CleanupPolicy):Promise<void>;
export function cleanupTransfers(drive:CleanupDrive,options?:{requiredBytes?:number;transferBytes?:number;excludeIds?:string[];now?:number}):Promise<{removed:{manifestId:string;messageId:string}[];policy:CleanupPolicy}>;
