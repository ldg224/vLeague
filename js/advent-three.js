// three.js for the Advent locker room and its cutscene (S-53), loaded only when the Advent tab opens. The same version as the Kits page (js/kits.js).
// The add-ons import 'three' by name, so league.html maps it (an import map before its first module script).
let once = null;
export function loadThree() {
  once ||= Promise.all([
    import('three'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/environments/RoomEnvironment.js'),
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
    import('three/addons/lights/RectAreaLightUniformsLib.js'),
  ]).then(([T, a, b, c, d, e, f, g]) => { g.RectAreaLightUniformsLib.init(); return { T, GLTFLoader: a.GLTFLoader, RoomEnvironment: b.RoomEnvironment, EffectComposer: c.EffectComposer, RenderPass: d.RenderPass, UnrealBloomPass: e.UnrealBloomPass, OutputPass: f.OutputPass }; });
  once.catch(() => { once = null; });
  return once;
}
