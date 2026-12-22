import {useEffect,useRef,useState} from 'react';
import {Check,ChevronDown} from 'lucide-react';
export type StorageUnit='MB'|'GB'|'TB';
export const unitBytes={MB:1_000_000,GB:1_000_000_000,TB:1_000_000_000_000};
const units:StorageUnit[]=['MB','GB','TB'];
export function StorageUnitSelect({value,onChange,disabled}:{value:StorageUnit;onChange:(unit:StorageUnit)=>void;disabled:boolean}){
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const [open,renderOpen]=useState(false),[highlight,renderHighlight]=useState(0);
  const openRef=useRef(false),highlightRef=useRef(0);
  const setOpen=(next:boolean)=>{openRef.current=next;renderOpen(next);};
  const setHighlight=(next:number)=>{highlightRef.current=next;renderHighlight(next);};
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
  useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
  if(ios)return <select className="native-storage-unit" aria-label="Storage limit unit" value={value} disabled={disabled} onChange={event=>onChange(event.target.value as StorageUnit)}>{units.map(unit=><option key={unit}>{unit}</option>)}</select>;
  const choose=(unit:StorageUnit)=>{onChange(unit);setOpen(false);trigger.current?.focus();};
  return <div className="storage-unit-picker" ref={root}><button ref={trigger} className="storage-unit-trigger" role="combobox" aria-label="Storage limit unit" aria-haspopup="listbox" aria-expanded={open} aria-controls="storage-unit-options" aria-activedescendant={open?'storage-unit-'+units[highlight]:undefined} disabled={disabled} onClick={()=>{setHighlight(units.indexOf(value));setOpen(!openRef.current);}} onKeyDown={event=>{
    if(event.key==='Escape'&&openRef.current){event.preventDefault();event.stopPropagation();setOpen(false);}
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();if(!openRef.current){setOpen(true);setHighlight(units.indexOf(value));}else setHighlight(event.key==='Home'?0:event.key==='End'?2:(highlightRef.current+(event.key==='ArrowDown'?1:-1)+3)%3);}
    if((event.key==='Enter'||event.key===' ')&&openRef.current){event.preventDefault();choose(units[highlightRef.current]);}
    if(event.key==='Tab')setOpen(false);
  }}>{value}<ChevronDown size={15}/></button>{open&&<div id="storage-unit-options" className="storage-unit-options" role="listbox" aria-label="Storage units">{units.map((unit,index)=><button id={'storage-unit-'+unit} key={unit} role="option" aria-selected={value===unit} className={highlight===index?'highlighted':''} tabIndex={-1} onPointerMove={event=>{if(event.movementX||event.movementY)setHighlight(index);}} onClick={()=>choose(unit)}>{unit}{value===unit&&<Check size={14}/>}</button>)}</div>}</div>;
}
