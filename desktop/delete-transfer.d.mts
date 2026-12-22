import type {CleanupDrive} from './cleanup.mjs';
import type {Message} from '../src/types';
type RecordMessage=Omit<Message,'status'|'error'|'progress'>;
export function deleteTransfer(drive:CleanupDrive&{replaceCleanupMessage(id:string,message:RecordMessage):Promise<void>},options:{messageId:string;fileId?:string;expectedMode:'trash'|'permanent'}):Promise<{manifestId:string;message:RecordMessage|null;mode:'trash'|'permanent'}>;
