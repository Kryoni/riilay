import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
export function PointerMenu({point,close,children}:{point:{x:number;y:number};close:()=>void;children:ReactNode}){
  const node=useRef<HTMLElement>(null);
  const [position,setPosition]=useState(point);
  useLayoutEffect(()=>{
    const menu=node.current;if(!menu)return;
    const previous=document.activeElement as HTMLElement|null;
    const place=()=>{const box=menu.getBoundingClientRect();setPosition({x:Math.max(8,Math.min(point.x,innerWidth-box.width-8)),y:Math.max(8,Math.min(point.y,innerHeight-box.height-8))});};
    place();const resize=new ResizeObserver(place);resize.observe(menu);
    const items=()=>Array.from(menu.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]'));
    menu.querySelectorAll('button,a[href]').forEach(item=>item.setAttribute('role','menuitem'));items()[0]?.focus({preventScroll:true});
    const outside=(event:PointerEvent)=>{if(!menu.contains(event.target as Node))close();};
    const scroll=(event:Event)=>{if(!menu.contains(event.target as Node))close();};
    const key=(event:KeyboardEvent)=>{
      const list=items(),index=list.indexOf(document.activeElement as HTMLElement);
      if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?list.length-1:(index+(event.key==='ArrowDown'?1:-1)+list.length)%list.length;list[next]?.focus();}
      if(event.key==='Escape'||event.key==='Tab')close();
    };
    document.addEventListener('pointerdown',outside,true);document.addEventListener('scroll',scroll,true);menu.addEventListener('keydown',key);window.addEventListener('resize',close);
    return()=>{resize.disconnect();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('scroll',scroll,true);menu.removeEventListener('keydown',key);window.removeEventListener('resize',close);if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[point,close]);
  return createPortal(<section className="pointer-menu" role="menu" aria-label="Transfer actions" ref={node} style={{left:position.x,top:position.y}} onClick={event=>{if((event.target as HTMLElement).closest('button:not(:disabled),a[href]'))close();}}>{children}</section>,document.body);
}
