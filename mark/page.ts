declare global{interface Window{__smMark?:{toggle:()=>void}}}

const api={toggle:()=>{}};
(async()=>{
 if(window.__smMark){window.__smMark.toggle();return;}
 window.__smMark=api;
 try{
  await import('./host');
  await import('../extension/main-world');
  api.toggle=(await import('./panel')).mountPanel();
 }catch(error){delete window.__smMark;console.error('Spatial Mirror Ink',error);}
})();
export {};
