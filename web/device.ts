export function browserPlatform(): 'iphone' | 'windows' {
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iphone' : 'windows';
}
export const defaultDeviceName = (platform: 'iphone' | 'windows') => platform === 'iphone' ? 'My iPhone' : 'My Windows browser';
