import icon from '../assets/riilay-brand-pack/icons/source/riilay-icon.svg';
import dark from '../assets/riilay-transparent-logos/logo/riilay-logo-ink-orange-h96.png';
import light from '../assets/riilay-transparent-logos/logo/riilay-logo-white-peach-h96.png';
import markDark from '../assets/riilay-squiggle/svg/riilay-squiggle-orange-thin.svg';
import markLight from '../assets/riilay-squiggle/svg/riilay-squiggle-white-thin.svg';
export function BrandIcon({size=40}:{size?:number}) {return <img className="riilay-icon" src={icon} width={size} height={size} alt=""/>;}
export function BrandWordmark() {return <span className="riilay-wordmark"><img className="riilay-wordmark-light" src={dark} alt="riilay"/><img className="riilay-wordmark-dark" src={light} alt="riilay"/></span>;}
export function BrandMark({size=32}:{size?:number}) {return <span className="riilay-mark" style={{width:size,height:size}}><img className="riilay-wordmark-light" src={markDark} alt=""/><img className="riilay-wordmark-dark" src={markLight} alt=""/></span>;}
