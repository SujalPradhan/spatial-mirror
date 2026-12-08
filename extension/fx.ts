import type * as Hands from './fx/hands';
import type * as Visor from './fx/visor';
import type * as CloakMod from './fx/cloak';
import type * as Bg from './fx/bg';

/** Effect code that is loaded when an effect is first turned on. The extension fills it at start; bookmark mode fetches each piece on demand. */
export interface Fx {hands?:typeof Hands;visor?:typeof Visor;cloak?:typeof CloakMod;bg?:typeof Bg}
export type FxName=keyof Fx;
export const FX_NAMES:FxName[]=['hands','visor','cloak','bg'];
export const fx:Fx={};
