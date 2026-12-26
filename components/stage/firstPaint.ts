/**
 * What a page must know before it first paints: the learner's choice of dark or light and of motion
 * (`lights.ts`, `components/ui/motion.ts`), or a light page would open as night and then turn. It runs in
 * the head, because a browser may paint the body before a script inside it has run. The player in another
 * site's page takes none of these choices: it is always light.
 */
export const FIRST_PAINT = `(function(d){if(location.pathname==="/embed"){d.world="paper";return}try{var s=localStorage;if(s["unseen.lights"]==="true")d.lights="on";if(s["unseen.motion"]==="false")d.motion="off"}catch(e){}d.world=d.lights?"paper":"dark"})(document.documentElement.dataset)`;
