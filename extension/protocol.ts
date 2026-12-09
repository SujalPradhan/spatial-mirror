import type {CloakColour,CloakStatus,ColourRange,LightState,PickInfo} from './cloak-math';
export const NS='sm-ink';
export const BACKGROUNDS=['off','slides','blur','screen'] as const;
export type Background=typeof BACKGROUNDS[number];
export const BACKGROUND_LABELS:Record<Background,string>={off:'Background off',slides:'Slides',blur:'Blur',screen:'Screen behind you'};
export const LAYOUTS=['corner','side','full'] as const;
export type Layout=typeof LAYOUTS[number];
export const LAYOUT_LABELS:Record<Layout,string>={corner:'Corner',side:'Side',full:'Full'};
export const SLIDE_COUNT=6;
export type SegState='idle'|'ok'|'failed';
export type Presenter='in'|'out';
export interface InkConfig {ink:boolean;keep:boolean;lightboard:boolean;colour:string;background:Background;slide:number;guide:boolean;clearAt:number;layout:Layout;presenter:Presenter;videoVolume:number;duck:boolean;hear:boolean;palm:boolean;teleport:boolean;teleportLeave:boolean;visor:boolean;visorPhrase:string;cloak:boolean;cloakColour:CloakColour;cloakSensitivity:number;cloakCapture:number;cloakPick:number;cloakCustom:ColourRange|null;visorDebug:boolean;visorToggle:number;visorSound:boolean;swap:boolean}
export const DUCK_LEVEL=.3;
export const PRESENTER_MS=250;
export const DEFAULT_CONFIG:InkConfig={ink:true,keep:false,lightboard:true,colour:'#ff3b30',background:'off',slide:0,guide:true,clearAt:0,layout:'corner',presenter:'in',videoVolume:.6,duck:true,hear:false,palm:false,teleport:false,teleportLeave:false,visor:false,visorPhrase:'My team',cloak:false,cloakColour:'green',cloakSensitivity:.5,cloakCapture:0,cloakPick:0,cloakCustom:null,visorDebug:false,visorToggle:0,visorSound:true,swap:false};
export const CUSTOM_KEY='cloakCustom';
export const ASSET_KEY='visorAssets',ASSET_MAX=3*1024*1024;
export interface VisorAssets {image?:string;audio?:string}
export const COLOURS=['#ff3b30','#ffd60a','#30d158','#0a84ff'];
export type TrackerState='idle'|'loading'|'ready'|'failed';
export interface InkStatus {tracker:TrackerState;hand:boolean;fps:number;ms:number;seg?:SegState;segMs?:number;share?:boolean;cloak?:CloakStatus;pick?:PickInfo;light?:LightState;fxFailed?:string[]}
export const IDLE_STATUS:InkStatus={tracker:'idle',hand:false,fps:0,ms:0};
export const statusText=(s:InkStatus,ink:boolean)=>!ink?'Ink off':s.seg==='failed'?'Background failed, set to off':s.tracker==='failed'?'Tracker failed':s.tracker==='idle'?'Waiting for camera':s.tracker==='loading'?'Tracker starting':s.hand?'Tracking ok':'No hand';
/** Effects that can be added in bookmark mode. Each is on when its config switch is on. */
export const MODULES=['ink','teleport','visor','cloak','background','swap'] as const;
export type ModuleName=typeof MODULES[number];
export const MODULE_INFO:Record<ModuleName,{title:string;blurb:string}>={
 ink:{title:'Ink',blurb:'Draw in the air with a pinch'},
 teleport:{title:'Teleport',blurb:'Two fingers to your forehead and you vanish'},
 visor:{title:'Visor look',blurb:'A hero visor and caption beside your head'},
 cloak:{title:'Cloak',blurb:'Hide a plain coloured cloth'},
 background:{title:'Background',blurb:'Blur, slides or a shared screen behind you'},
 swap:{title:'Object swap',blurb:'A phone in your hand becomes an apple'},
};
export const moduleOn=(c:InkConfig,m:ModuleName)=>m==='background'?c.background!=='off':c[m];
export const moduleSwitch=(m:ModuleName,on:boolean):Partial<InkConfig>=>m==='background'?{background:on?'blur':'off'}:{[m]:on} as Partial<InkConfig>;
